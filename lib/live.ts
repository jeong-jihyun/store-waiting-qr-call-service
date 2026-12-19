"use client";
// 실서비스 데이터 계층(Firebase). 화면은 체험판과 똑같은 모양(DemoState·StoreView)으로 받는다.
//  - 직원 화면(/store, /admin): 로그인 → 내가 속한 매장들의 오늘 대기·직원·기기·오류 실시간 구독
//  - 손님·TV(/guest, /display): 로그인 없이 공개 상황판 + 내 대기표 하나만 구독
//  - 모든 대기 변경은 서버 API(트랜잭션)로만
import { useEffect, useState, useSyncExternalStore } from "react";
import { GoogleAuthProvider, User, getRedirectResult, onAuthStateChanged, signInWithCustomToken, signInWithPopup, signInWithRedirect, signOut } from "firebase/auth";
import { Unsubscribe, addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where } from "firebase/firestore";
import { LIVE, fbAuth, fbDb } from "./firebase/client.ts";
import { DEFAULT_SETTINGS, StoreSettings, Waiting } from "./queue.ts";
import type { Board, StoreDoc } from "./server/ops.ts";
import { kstDay, queueScope } from "./server/ops.ts";
import type { DemoState, Device, ErrorKind, ErrorLog, NoticeLog, Staff, StoreView } from "./demoStore.ts";

const ACTIVE_KEY = "nextcall-active-store";
export interface RecordRow {
  id: string;
  day: string;
  number: number;
  party: number;
  status: Waiting["status"];
  source: "QR" | "STAFF";
  createdAt: number;
  calledAt: number | null;
  endedAt: number | null;
  phoneMasked: string;
}
export interface AuditRow {
  at: number;
  name: string;
  action: string;
  detail: string;
}
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// ---------- 로그인 ----------
interface AuthState {
  ready: boolean;
  user: User | null;
}
let auth: AuthState = { ready: false, user: null };
let authStarted = false;
function startAuth() {
  if (authStarted || !LIVE) return;
  authStarted = true;
  // 휴대폰에서 구글로 넘어갔다 돌아온 경우 결과를 마무리하고, 실패하면 이유를 남긴다
  getRedirectResult(fbAuth()).catch((e) => {
    authError = googleErrorText((e as { code?: string }).code ?? "");
    emit();
  });
  onAuthStateChanged(fbAuth(), (u) => {
    auth = { ready: true, user: u };
    startStaff();
    emit();
  });
}
export function useAuth() {
  useEffect(startAuth, []);
  return useSyncExternalStore(subscribe, () => auth, () => auth);
}
let authError = "";
export const getAuthError = () => authError;
function googleErrorText(code: string) {
  if (code === "auth/network-request-failed") return "인터넷 연결이 불안정해 구글 로그인을 마치지 못했어요. 다시 눌러 주세요.";
  if (code === "auth/web-storage-unsupported") return "이 브라우저 설정(쿠키 차단·비공개 모드)에서는 구글 로그인이 안 돼요. 일반 창에서 열거나 카카오·네이버로 로그인해 주세요.";
  return code ? "구글 로그인을 마치지 못했어요. 다시 눌러 주세요." : "";
}
/** 휴대폰·태블릿: 새 창(팝업) 대신 같은 화면에서 구글로 갔다가 돌아오기 — 팝업은 휴대폰에서 결과를 놓치기 쉬움 */
const isMobile = () => typeof navigator !== "undefined" && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));
export async function signInGoogle() {
  // 계정 고르기는 구글 기본 동작에 맡김(계정 1개면 바로, 여러 개면 구글이 알아서 고르기 화면)
  const p = new GoogleAuthProvider();
  authError = "";
  if (isMobile()) return signInWithRedirect(fbAuth(), p);
  try {
    await signInWithPopup(fbAuth(), p);
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") await signInWithRedirect(fbAuth(), p);
    else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") throw e;
  }
}
export const logout = () => signOut(fbAuth());
export const signInWithToken = (t: string) => signInWithCustomToken(fbAuth(), t);
export async function idToken() {
  const u = fbAuth().currentUser;
  if (!u) throw new Error("로그인이 필요해요.");
  return u.getIdToken();
}

async function api<T = Record<string, unknown>>(path: string, body: unknown, needAuth = true): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (needAuth) {
    const u = fbAuth().currentUser;
    if (!u) throw new Error("로그인이 필요해요.");
    headers.authorization = `Bearer ${await u.getIdToken()}`;
  }
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw new Error("인터넷 연결을 확인해 주세요.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data.error || "잠시 후 다시 시도해 주세요."), { data, status: res.status });
  return data;
}

// ---------- 직원 화면 실시간 상태 ----------
let staffState: DemoState | null = null;
let storeDocs: { id: string; doc: StoreDoc }[] = [];
const perStore = new Map<string, { scope: string; unsubs: Unsubscribe[]; waitings: Waiting[]; staff: Staff[]; devices: Device[]; errors: ErrorLog[]; notices: NoticeLog[] }>();
let storesUnsub: Unsubscribe | null = null;
let storesLoaded = false;
let watchedDay = "";

function rebuild() {
  const active = (() => {
    try {
      return localStorage.getItem(ACTIVE_KEY) ?? "";
    } catch {
      return "";
    }
  })();
  const stores = storeDocs.map(({ id, doc: d }) => ({
    id,
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
    nextNumber: d.settings?.open24h || d.day === kstDay(Date.now()) ? d.nextNumber : 1,
    createdAt: d.createdAt,
  }));
  const all = [...perStore.values()];
  staffState = {
    stores,
    activeStoreId: stores.some((s) => s.id === active) ? active : stores[0]?.id ?? "",
    waitings: all.flatMap((p) => p.waitings),
    staff: all.flatMap((p) => p.staff),
    devices: all.flatMap((p) => p.devices),
    errors: all.flatMap((p) => p.errors).sort((a, b) => b.at - a.at),
    notices: all.flatMap((p) => p.notices).sort((a, b) => b.at - a.at),
    day: kstDay(Date.now()),
  };
  emit();
}

function scopeOf(d: StoreDoc) {
  return queueScope({ settings: { ...DEFAULT_SETTINGS, ...d.settings }, session: d.session }, Date.now());
}

function watchStore(id: string, d: StoreDoc) {
  const db = fbDb();
  const sc = scopeOf(d);
  const entry = { scope: `${sc.field}:${sc.value}`, unsubs: [] as Unsubscribe[], waitings: [] as Waiting[], staff: [] as Staff[], devices: [] as Device[], errors: [] as ErrorLog[], notices: [] as NoticeLog[] };
  perStore.set(id, entry);
  const base = doc(db, "stores", id);
  entry.unsubs.push(
    onSnapshot(query(collection(base, "waitings"), where(sc.field, "==", sc.value)), (s) => {
      entry.waitings = s.docs.map((d) => ({ ...(d.data() as Waiting), id: d.id, storeId: id }));
      rebuild();
    }),
    onSnapshot(collection(base, "staff"), (s) => {
      entry.staff = s.docs.map((d) => {
        const x = d.data() as { name: string; role: Staff["role"]; inviteCode?: string; active: boolean; uid?: string };
        return { id: d.id, storeId: id, name: x.name, role: x.role, inviteCode: x.uid ? "연결됨" : x.inviteCode ?? d.id, active: x.active };
      });
      rebuild();
    }),
    onSnapshot(collection(base, "devices"), (s) => {
      entry.devices = s.docs.map((d) => ({ ...(d.data() as Omit<Device, "id" | "storeId">), id: d.id, storeId: id }));
      rebuild();
    }),
    onSnapshot(query(collection(base, "notifications"), orderBy("at", "desc"), limit(50)), (s) => {
      entry.notices = s.docs.map((d) => ({ ...(d.data() as Omit<NoticeLog, "id" | "storeId">), id: d.id, storeId: id }));
      rebuild();
    }),
    onSnapshot(query(collection(base, "errors"), orderBy("at", "desc"), limit(100)), (s) => {
      entry.errors = s.docs.map((d) => ({ ...(d.data() as Omit<ErrorLog, "id" | "storeId">), id: d.id, storeId: id }));
      rebuild();
    })
  );
}

function startStaff() {
  storesUnsub?.();
  perStore.forEach((p) => p.unsubs.forEach((u) => u()));
  perStore.clear();
  storeDocs = [];
  storesLoaded = false;
  staffState = null;
  const u = auth.user;
  if (!u) return;
  watchedDay = kstDay(Date.now());
  storesUnsub = onSnapshot(query(collection(fbDb(), "stores"), where(`members.${u.uid}`, "in", ["MANAGER", "STAFF"])), (s) => {
    storeDocs = s.docs.map((d) => ({ id: d.id, doc: d.data() as StoreDoc }));
    const ids = new Set(storeDocs.map((x) => x.id));
    for (const { id, doc: d } of storeDocs) {
      const sc = scopeOf(d);
      const cur = perStore.get(id);
      // 24시간 켜기·번호 다시 시작으로 대기 묶음이 바뀌면 다시 구독
      if (cur && cur.scope !== `${sc.field}:${sc.value}`) (cur.unsubs.forEach((x) => x()), perStore.delete(id));
      if (!perStore.has(id)) watchStore(id, d);
    }
    for (const [id, p] of perStore) if (!ids.has(id)) (p.unsubs.forEach((x) => x()), perStore.delete(id));
    storesLoaded = true;
    rebuild();
  });
  // 자정이 지나면 오늘 대기 구독을 새로 건다
  setInterval(() => {
    if (kstDay(Date.now()) !== watchedDay && auth.user) startStaff();
  }, 60000);
}

export function useStaffState() {
  useEffect(startAuth, []);
  return useSyncExternalStore(subscribe, () => staffState, () => null);
}
export function useStoresLoaded() {
  useSyncExternalStore(subscribe, () => staffState, () => null);
  return storesLoaded;
}

// ---------- 손님·TV 공개 상태 ----------
let publicKey = "";
let publicView: StoreView | null = null;
let publicMissing = false;
let board: Board | null = null;
let mine: Waiting | null = null;
let pubUnsubs: Unsubscribe[] = [];

function buildPublic(storeId: string) {
  if (!board) return;
  const settings: StoreSettings = { ...DEFAULT_SETTINGS, ...board.settings, defaultTurnMinutes: board.turnMinutes };
  const pseudo: Waiting[] = [
    ...board.queue.map((q, i) => ({ number: q.number, party: q.party, status: q.status as Waiting["status"], createdAt: q.createdAt, sortKey: (i + 1) * 1000 })),
    ...board.calling.map((c) => ({ number: c.number, party: 0, status: "CALLED" as const, createdAt: c.calledAt, calledAt: c.calledAt, sortKey: 0 })),
  ].map((x) => ({
    id: `b-${x.number}`,
    storeId,
    ticket: "",
    phoneMasked: "",
    phoneLast4: "",
    note: "",
    source: "QR" as const,
    recallCount: 0,
    deferCount: 0,
    notifyConsent: false,
    events: [{ from: null, to: x.status, at: x.createdAt, by: "SYSTEM" as const }],
    ...x,
  }));
  let list = pseudo;
  if (mine) {
    const m = mine;
    const idx = list.findIndex((w) => w.number === m.number);
    const merged = { ...m, sortKey: idx >= 0 ? list[idx].sortKey : m.sortKey };
    list = idx >= 0 ? list.map((w, i) => (i === idx ? merged : w)) : [...list, merged];
  }
  const store = { id: storeId, settings, nextNumber: 0, createdAt: 0 };
  publicView = {
    all: { stores: [store], activeStoreId: storeId, waitings: list, staff: [], devices: [], errors: [], day: kstDay(Date.now()) },
    store,
    storeId,
    settings,
    waitings: list,
  };
  emit();
}

function startPublic(storeId: string, ticket: string | null) {
  if (!LIVE) return;
  const key = `${storeId}:${ticket ?? ""}`;
  if (key === publicKey) return;
  publicKey = key;
  pubUnsubs.forEach((u) => u());
  pubUnsubs = [];
  board = null;
  mine = null;
  publicView = null;
  publicMissing = false;
  if (!storeId) {
    publicMissing = true;
    emit();
    return;
  }
  const db = fbDb();
  pubUnsubs.push(
    onSnapshot(
      doc(db, "stores", storeId, "public", "board"),
      (s) => {
        if (!s.exists()) {
          publicMissing = true;
          emit();
          return;
        }
        board = s.data() as Board;
        buildPublic(storeId);
      },
      () => {
        publicMissing = true;
        emit();
      }
    )
  );
  if (ticket)
    pubUnsubs.push(
      onSnapshot(doc(db, "stores", storeId, "waitings", ticket), (s) => {
        mine = s.exists() ? ({ ...(s.data() as Waiting), id: s.id, storeId } as Waiting) : null;
        buildPublic(storeId);
      })
    );
}

export function usePublic(storeId: string, ticket: string | null) {
  useEffect(() => startPublic(storeId, ticket), [storeId, ticket]);
  return useSyncExternalStore(subscribe, () => publicView, () => null);
}
export const isPublicMissing = () => publicMissing;

// ---------- 동작(서버 API · 기기/오류 기록) ----------
export const live = {
  idToken,
  selectStore(id: string) {
    try {
      localStorage.setItem(ACTIVE_KEY, id);
    } catch {}
    rebuild();
  },
  findByTicket(token: string) {
    const t = token.toUpperCase();
    return staffState?.waitings.find((w) => w.id === t || w.ticket === t);
  },
  async guestJoin(storeId: string, input: { party: number; phone: string; note: string; notifyConsent: boolean }) {
    try {
      const r = await api<{ ticket: string; number: number; error?: string }>("/api/public/join", { storeId, ...input, privacy: true }, false);
      if (r.error === "DUPLICATE") return { ok: false as const, reason: "DUPLICATE" as const, ticket: r.ticket, number: r.number };
      return { ok: true as const, ticket: r.ticket, number: r.number };
    } catch (e) {
      const d = (e as { data?: { error?: string } }).data;
      if (d?.error && ["CLOSED", "PAUSED", "FULL", "HOLIDAY", "HOURS", "INVALID"].includes(d.error)) return { ok: false as const, reason: d.error as "CLOSED" };
      throw e;
    }
  },
  guestTicket: (storeId: string, ticket: string, action: "cancel" | "defer") => api("/api/public/ticket", { storeId, ticket, action }, false),
  records: (storeId: string, from: string, to: string, audit: boolean) =>
    api<{ rows: RecordRow[]; audit: AuditRow[] }>("/api/staff/records", { storeId, from, to, audit }),
  retryNotice: (storeId: string, logId: string) => api("/api/staff/notify", { storeId, logId }),
  action: (storeId: string, body: Record<string, unknown>) => api<{ number?: number }>("/api/staff/action", { storeId, ...body }),
  store: (body: Record<string, unknown>) => api<Record<string, unknown>>("/api/staff/store", body),
  async heartbeat(storeId: string, id: string, kind: Device["kind"], name: string, detail: string) {
    if (!auth.user) return api("/api/public/beat", { storeId, id, kind }, false).catch(() => {});
    await setDoc(doc(fbDb(), "stores", storeId, "devices", id), { kind, name, detail, lastSeen: Date.now() }).catch(() => {});
  },
  removeDevice: (storeId: string, id: string) => deleteDoc(doc(fbDb(), "stores", storeId, "devices", id)),
  logError: (storeId: string, kind: ErrorKind, message: string) =>
    addDoc(collection(fbDb(), "stores", storeId, "errors"), { kind, message: message.slice(0, 290), at: Date.now(), resolved: false }).catch(() => {}),
  resolveError: (storeId: string, id: string, resolved: boolean) => updateDoc(doc(fbDb(), "stores", storeId, "errors", id), { resolved }),
};
