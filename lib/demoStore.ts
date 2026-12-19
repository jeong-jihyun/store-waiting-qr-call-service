"use client";
// 체험용 데이터 저장소(여러 매장) — 이 브라우저(localStorage)에만 저장된다.
// 2단계 이후 같은 함수 이름을 유지한 채 Firestore + 서버 API로 바꾼다.
//   stores/{storeId}, stores/{storeId}/waitings, staff, devices, errorLogs 구조와 1:1로 맞춘다.
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  cleanMedia,
  DEFAULT_SETTINGS,
  Status,
  StoreSettings,
  Waiting,
  applyAutoNotify,
  deferWaiting,
  maskPhone,
  queueOrder,
  transition,
  CALLING,
  QUEUED,
  FINISHED,
  withinHours,
  RejoinAt,
  markOrderNotices,
  moveTo,
  rejoin,
  undoFinish,
} from "./queue.ts";

const KEY = "nextcall-demo-v2";
const MY_KEY = "nextcall-my-ticket";
const DEVICE_KEY = "nextcall-device-id";

export interface Store {
  id: string;
  settings: StoreSettings;
  nextNumber: number;
  createdAt: number;
}
export type StaffRole = "MANAGER" | "STAFF";
export interface Staff {
  id: string;
  storeId: string;
  name: string;
  role: StaffRole;
  inviteCode: string;
  active: boolean;
}
export type DeviceKind = "STORE" | "TV" | "SCANNER";
export interface Device {
  id: string;
  storeId: string;
  kind: DeviceKind;
  name: string;
  lastSeen: number;
  detail: string;
}
export type ErrorKind = "SCAN" | "NOTIFY" | "DEVICE" | "SYSTEM";
export interface ErrorLog {
  id: string;
  storeId: string;
  at: number;
  kind: ErrorKind;
  message: string;
  resolved: boolean;
}
export interface NoticeLog {
  id: string;
  storeId: string;
  at: number;
  number: number;
  kindLabel: string;
  channel: "PUSH" | "SMS";
  ok: boolean;
  detail: string;
  retried: boolean;
}
export interface DemoState {
  stores: Store[];
  activeStoreId: string;
  waitings: Waiting[];
  staff: Staff[];
  devices: Device[];
  errors: ErrorLog[];
  notices?: NoticeLog[];
  day: string;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
let seq = 0;
const uid = (p = "w") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// 대문자+숫자만: 한글 자판 상태의 스캐너 입력도 대소문자 문제 없이 읽히게 한다
const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomToken(n = 12) {
  const a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => ALNUM[x % ALNUM.length]).join("");
}
const inviteCode = () => randomToken(6).toUpperCase();

function make(storeId: string, number: number, party: number, phone: string, createdAt: number, path: [Status, number][], extra: Partial<Waiting> = {}): Waiting {
  const m = maskPhone(phone);
  let w: Waiting = {
    id: uid(),
    storeId,
    ticket: randomToken(),
    number,
    party,
    phoneMasked: m.masked,
    phoneLast4: m.last4,
    note: "",
    source: "QR",
    status: "WAITING",
    sortKey: number * 1000,
    createdAt,
    recallCount: 0,
    deferCount: 0,
    notifyConsent: true,
    events: [{ from: null, to: "WAITING", at: createdAt, by: "GUEST" }],
    ...extra,
  };
  for (const [to, at] of path) w = transition(w, to, to === "NOTIFIED" ? "SYSTEM" : "STAFF", at);
  return w;
}

/** 지금 시각 기준 하루 운영 예시(모두 가상 데이터) */
export function seed(): DemoState {
  const now = Date.now();
  const min = 60000;
  const ago = (m: number) => now - m * min;
  const s1 = "store-noodle";
  const s2 = "store-cafe";
  const list: Waiting[] = [];
  let n = 1;
  const ends: Status[] = ["ENTERED", "ENTERED", "ENTERED", "CANCELLED", "ENTERED", "ENTERED", "NO_SHOW", "ENTERED", "ENTERED", "CANCELLED", "ENTERED", "ENTERED", "ENTERED", "ENTERED"];
  const parties = [2, 4, 2, 3, 1, 2, 4, 2, 3, 2, 2, 1, 2, 4];
  ends.forEach((end, i) => {
    const created = ago(130 - i * 6);
    const path: [Status, number][] = [["NOTIFIED", created + 8 * min]];
    if (end === "CANCELLED") path.push(["CANCELLED", created + 10 * min]);
    else {
      path.push(["CALLED", created + 16 * min]);
      path.push([end, created + (end === "NO_SHOW" ? 23 : 19) * min]);
    }
    list.push(make(s1, n++, parties[i], `0105555${String(1000 + n * 37).slice(-4)}`, created, path));
  });
  list.push(make(s1, n++, 4, "01041232481", ago(40), [["NOTIFIED", ago(20)], ["CALLED", ago(3)]]));
  const queued: [number, number, string][] = [[33, 2, "유아 의자 부탁드려요"], [28, 3, ""], [22, 2, ""], [17, 1, ""], [12, 5, "창가 자리 희망"], [6, 2, ""]];
  for (const [m, p, note] of queued) list.push(make(s1, n++, p, `0107777${String(2000 + n * 53).slice(-4)}`, ago(m), [], { note, source: m === 17 ? "STAFF" : "QR" }));
  const set1: StoreSettings = { ...DEFAULT_SETTINGS };
  const set2: StoreSettings = { ...DEFAULT_SETTINGS, storeName: "모퉁이 카페(예시 매장)", openTime: "09:00", closeTime: "21:00", maxQueue: 15, closedDays: [1] };
  let m2 = 1;
  const l2 = [make(s2, m2++, 2, "01088881111", ago(25), [["NOTIFIED", ago(10)], ["CALLED", ago(1)]]), make(s2, m2++, 1, "01088882222", ago(9), [])];
  const waitings = applyAutoNotify(list, set1, now).concat(applyAutoNotify(l2, set2, now));
  return {
    stores: [
      { id: s1, settings: set1, nextNumber: n, createdAt: ago(60 * 24 * 30) },
      { id: s2, settings: set2, nextNumber: m2, createdAt: ago(60 * 24 * 7) },
    ],
    activeStoreId: s1,
    waitings,
    staff: [
      { id: uid("st"), storeId: s1, name: "김점장(예시)", role: "MANAGER", inviteCode: inviteCode(), active: true },
      { id: uid("st"), storeId: s1, name: "이직원(예시)", role: "STAFF", inviteCode: inviteCode(), active: true },
      { id: uid("st"), storeId: s2, name: "박매니저(예시)", role: "MANAGER", inviteCode: inviteCode(), active: true },
    ],
    devices: [
      { id: uid("dv"), storeId: s1, kind: "SCANNER", name: "카운터 핸드 스캐너(예시)", lastSeen: ago(42), detail: "HANIS-SM530" },
      { id: uid("dv"), storeId: s2, kind: "TV", name: "입구 TV(예시)", lastSeen: ago(1), detail: "TV 화면" },
    ],
    errors: [
      { id: uid("er"), storeId: s1, at: ago(52), kind: "SCAN", message: "등록되지 않은 QR을 읽었어요(다른 매장 대기표 추정).", resolved: false },
      { id: uid("er"), storeId: s1, at: ago(95), kind: "NOTIFY", message: "7번 곧 차례 웹 푸시 전송 실패(알림 권한 없음) — 화면 표시로 대체됨.", resolved: true },
    ],
    day: today(),
  };
}

// ---- 외부 저장소 ----
let state: DemoState | null = null;
const listeners = new Set<() => void>();

function load(): DemoState {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as DemoState;
      if (p.day === today() && p.stores?.length) {
        p.stores = p.stores.map((s) => ({ ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings } }));
        state = p;
        return state;
      }
    }
  } catch {}
  state = seed();
  persist();
  return state;
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}
function set(next: DemoState) {
  state = next;
  persist();
  listeners.forEach((l) => l());
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) {
      try {
        state = JSON.parse(e.newValue);
        listeners.forEach((l) => l());
      } catch {}
    }
  });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** 화면 주소의 ?s=매장ID가 있으면 그 매장, 없으면 관리자가 고른 매장 */
export function currentStoreId(st: DemoState = load()) {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("s");
    if (q && st.stores.some((s) => s.id === q)) return q;
  }
  return st.stores.some((s) => s.id === st.activeStoreId) ? st.activeStoreId : st.stores[0].id;
}

export interface StoreView {
  all: DemoState;
  store: Store;
  storeId: string;
  settings: StoreSettings;
  waitings: Waiting[];
}
const viewCache = new WeakMap<DemoState, Map<string, StoreView>>();
export function viewOf(st: DemoState, id: string): StoreView {
  let m = viewCache.get(st);
  if (!m) viewCache.set(st, (m = new Map()));
  let v = m.get(id);
  if (!v) {
    const store = st.stores.find((s) => s.id === id)!;
    v = { all: st, store, storeId: id, settings: store.settings, waitings: st.waitings.filter((w) => w.storeId === id) };
    m.set(id, v);
  }
  return v;
}

/** 현재 매장 기준 화면 데이터 */
export function useDemo(): StoreView | null {
  const st = useSyncExternalStore(subscribe, () => load(), () => null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!st || !ready) return null;
  return viewOf(st, currentStoreId(st));
}

export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// ---- 동작 ----
function update(fn: (s: DemoState, now: number) => DemoState) {
  const now = Date.now();
  const next = fn(load(), now);
  const waitings = next.stores.flatMap((st) => applyAutoNotify(next.waitings.filter((w) => w.storeId === st.id), st.settings, now));
  set({ ...next, waitings });
}
const patchWaiting = (id: string, fn: (w: Waiting, now: number) => Waiting) =>
  update((s, now) => ({ ...s, waitings: s.waitings.map((w) => (w.id === id ? fn(w, now) : w)) }));

export function changeStatus(id: string, to: Status, reason?: string) {
  patchWaiting(id, (w, now) => transition(w, to, "STAFF", now, reason));
}
export function callWaiting(id: string) {
  patchWaiting(id, (w, now) => transition(w.status === "DEFERRED" ? transition(w, "WAITING", "STAFF", now) : w, "CALLED", "STAFF", now));
}
/** 대기표 스캔 입장: 호출 전이면 호출을 거쳐 입장으로 기록 */
export function enterByScan(id: string, source: string) {
  patchWaiting(id, (w, now) => {
    let x = w;
    if (x.status === "DEFERRED") x = transition(x, "WAITING", "STAFF", now);
    if (QUEUED.includes(x.status)) x = transition(x, "CALLED", "STAFF", now, "스캔 입장");
    return transition(x, "ENTERED", "STAFF", now, source.startsWith("직원") || source.startsWith("대기 없이") ? source : `대기표 스캔(${source})`);
  });
}

/** 대기순 바로잡기: 한 매장 대기만 바꾸고, 앞 팀 수가 늘어난 손님에게 표시 */
function adjustStore(id: string, fn: (mine: Waiting[], now: number) => Waiting[]) {
  update((s, now) => {
    const w = s.waitings.find((x) => x.id === id)!;
    const mine = s.waitings.filter((x) => x.storeId === w.storeId);
    const next = markOrderNotices(mine, fn(mine, now), now, id);
    return { ...s, waitings: s.waitings.filter((x) => x.storeId !== w.storeId).concat(next) };
  });
}
export function undoWaiting(id: string, reason: string) {
  adjustStore(id, (mine, now) => mine.map((x) => (x.id === id ? undoFinish(x, now, reason) : x)));
}
export function rejoinWaiting(id: string, at: RejoinAt, reason: string) {
  adjustStore(id, (mine, now) => rejoin(mine, id, at, now, reason));
}
export function moveWaiting(id: string, index: number, reason: string) {
  adjustStore(id, (mine, now) => moveTo(mine, id, index, now, reason));
}

export interface NewWaitingInput {
  party: number;
  phone: string;
  note: string;
  source: "QR" | "STAFF";
  notifyConsent: boolean;
}
export type AddResult = { ok: true; waiting: Waiting } | { ok: false; reason: "CLOSED" | "PAUSED" | "FULL" | "DUPLICATE" | "HOLIDAY" | "HOURS"; waiting?: Waiting };

export function isClosedToday(settings: StoreSettings, now = new Date()) {
  // 휴대폰 시간대와 관계없이 한국 시간 요일로 판단(서버와 같은 기준)
  return settings.closedDays.includes(new Date(now.getTime() + 9 * 3600000).getUTCDay());
}

export function addWaiting(input: NewWaitingInput, storeId = currentStoreId()): AddResult {
  const s = load();
  const store = s.stores.find((x) => x.id === storeId)!;
  const mine = s.waitings.filter((w) => w.storeId === storeId);
  if (input.source === "QR") {
    if (isClosedToday(store.settings)) return { ok: false, reason: "HOLIDAY" };
    if (store.settings.accept !== "OPEN") return { ok: false, reason: store.settings.accept as "CLOSED" | "PAUSED" };
    const d = new Date(Date.now() + 9 * 3600000);
    if (!withinHours(store.settings, d.getUTCHours() * 60 + d.getUTCMinutes())) return { ok: false, reason: "HOURS" };
    if (mine.filter((w) => QUEUED.includes(w.status)).length >= store.settings.maxQueue) return { ok: false, reason: "FULL" };
  }
  const active = mine.filter((w) => [...QUEUED, ...CALLING].includes(w.status));
  const m = maskPhone(input.phone || "00000000000");
  if (input.phone) {
    const dup = active.find((w) => w.phoneMasked === m.masked);
    if (dup) return { ok: false, reason: "DUPLICATE", waiting: dup };
  }
  const now = Date.now();
  const order = queueOrder(mine);
  const w: Waiting = {
    id: uid(),
    storeId,
    ticket: randomToken(),
    number: store.nextNumber,
    party: input.party,
    phoneMasked: input.phone ? m.masked : "연락처 없음",
    phoneLast4: input.phone ? m.last4 : "",
    ...(input.phone ? { phone: input.phone.replace(/\D/g, "") } : {}),
    note: input.note.trim().slice(0, 60),
    source: input.source,
    status: "WAITING",
    sortKey: (order.at(-1)?.sortKey ?? 0) + 1000,
    createdAt: now,
    recallCount: 0,
    deferCount: 0,
    notifyConsent: input.notifyConsent,
    events: [{ from: null, to: "WAITING", at: now, by: input.source === "QR" ? "GUEST" : "STAFF" }],
  };
  update((cur) => ({
    ...cur,
    waitings: [...cur.waitings, w],
    stores: cur.stores.map((x) => (x.id === storeId ? { ...x, nextNumber: x.nextNumber + 1 } : x)),
  }));
  return { ok: true, waiting: w };
}

export function findByTicket(token: string) {
  const t = token.toUpperCase();
  return load().waitings.find((w) => w.ticket === t);
}

export function guestCancel(id: string) {
  patchWaiting(id, (w, now) => transition(w, "CANCELLED", "GUEST", now, "손님 취소"));
}
export function guestDefer(id: string) {
  update((s, now) => {
    const w = s.waitings.find((x) => x.id === id)!;
    const st = s.stores.find((x) => x.id === w.storeId)!;
    const mine = deferWaiting(s.waitings.filter((x) => x.storeId === w.storeId), id, st.settings, now);
    return { ...s, waitings: s.waitings.filter((x) => x.storeId !== w.storeId).concat(mine) };
  });
}

// ---- 매장 관리 ----
export function saveSettings(patch: Partial<StoreSettings>, storeId = currentStoreId()) {
  update((s) => ({
    ...s,
    stores: s.stores.map((x) => (x.id === storeId ? { ...x, settings: { ...x.settings, ...patch, ...(patch.media ? { media: cleanMedia(patch.media, x.settings.media) } : {}) } } : x)),
  }));
}
export function selectStore(id: string) {
  update((s) => ({ ...s, activeStoreId: id }));
}
export function addStore(name: string) {
  const id = uid("store");
  update((s) => ({
    ...s,
    activeStoreId: id,
    stores: [...s.stores, { id, settings: { ...DEFAULT_SETTINGS, storeName: name.trim(), accept: "PAUSED" }, nextNumber: 1, createdAt: Date.now() }],
  }));
  return id;
}
export function deleteStore(id: string) {
  const s = load();
  if (s.stores.length <= 1) throw new Error("매장이 하나뿐이라 삭제할 수 없어요.");
  if (s.waitings.some((w) => w.storeId === id && !FINISHED.includes(w.status))) throw new Error("진행 중인 대기가 있어 삭제할 수 없어요.");
  update((cur) => {
    const stores = cur.stores.filter((x) => x.id !== id);
    return {
      ...cur,
      stores,
      activeStoreId: cur.activeStoreId === id ? stores[0].id : cur.activeStoreId,
      waitings: cur.waitings.filter((w) => w.storeId !== id),
      staff: cur.staff.filter((x) => x.storeId !== id),
      devices: cur.devices.filter((x) => x.storeId !== id),
      errors: cur.errors.filter((x) => x.storeId !== id),
    };
  });
}

// ---- 직원 ----
export function addStaff(name: string, role: StaffRole, storeId = currentStoreId()) {
  update((s) => ({ ...s, staff: [...s.staff, { id: uid("st"), storeId, name: name.trim(), role, inviteCode: inviteCode(), active: true }] }));
}
export function patchStaff(id: string, patch: Partial<Staff>) {
  update((s) => ({ ...s, staff: s.staff.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}
export function reissueInvite(id: string) {
  patchStaff(id, { inviteCode: inviteCode() });
}

// ---- 기기 ----
export function thisDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) localStorage.setItem(DEVICE_KEY, (id = uid("dv")));
    return id;
  } catch {
    return "dv-unknown";
  }
}
export function heartbeat(kind: DeviceKind, name: string, detail: string, storeId = currentStoreId()) {
  const base = thisDeviceId();
  const id = kind === "SCANNER" ? `${base}-${detail}` : `${base}-${kind}`;
  update((s) => ({ ...s, devices: [...s.devices.filter((d) => d.id !== id), { id, storeId, kind, name, detail, lastSeen: Date.now() }] }));
}
export function removeDevice(id: string) {
  update((s) => ({ ...s, devices: s.devices.filter((d) => d.id !== id) }));
}
/** 화면 기기는 2분, 스캐너는 마지막 스캔 30분 이내면 정상 */
export function deviceOnline(d: Device, now = Date.now()) {
  return now - d.lastSeen < (d.kind === "SCANNER" ? 30 * 60000 : 2 * 60000);
}

// ---- 오류·장애 ----
export function logError(kind: ErrorKind, message: string, storeId = currentStoreId()) {
  update((s) => ({ ...s, errors: [{ id: uid("er"), storeId, at: Date.now(), kind, message, resolved: false }, ...s.errors].slice(0, 200) }));
}
export function resolveError(id: string, resolved = true) {
  update((s) => ({ ...s, errors: s.errors.map((e) => (e.id === id ? { ...e, resolved } : e)) }));
}
/** 비상: 모든 매장 신규 접수 일시중지 */
export function pauseAllStores() {
  update((s) => ({ ...s, stores: s.stores.map((x) => ({ ...x, settings: { ...x.settings, accept: "PAUSED" as const } })) }));
}
/** 대기열 복구: 순서를 다시 매기고, 다음 번호가 이미 쓴 번호보다 작으면 바로잡는다 */
export function repairQueue(storeId = currentStoreId()) {
  const s = load();
  const mine = s.waitings.filter((w) => w.storeId === storeId);
  const order = queueOrder(mine);
  const keys = new Map(order.map((w, i) => [w.id, (i + 1) * 1000]));
  const nums = mine.map((w) => w.number);
  const duplicates = nums.length - new Set(nums).size;
  const maxNum = Math.max(0, ...nums);
  update((cur) => ({
    ...cur,
    waitings: cur.waitings.map((w) => (keys.has(w.id) ? { ...w, sortKey: keys.get(w.id)! } : w)),
    stores: cur.stores.map((x) => (x.id === storeId && x.nextNumber <= maxNum ? { ...x, nextNumber: maxNum + 1 } : x)),
  }));
  return { reordered: order.length, duplicates };
}
/** 번호 다시 시작: 진행 중인 대기가 없을 때만 1번부터 */
export function resetNumbering(storeId = currentStoreId()) {
  const s = load();
  if (s.waitings.some((w) => w.storeId === storeId && !FINISHED.includes(w.status))) throw new Error("진행 중인 대기가 있어 번호를 다시 시작할 수 없어요.");
  update((cur) => ({ ...cur, stores: cur.stores.map((x) => (x.id === storeId ? { ...x, nextNumber: 1 } : x)) }));
}

export function resetDemo() {
  set(seed());
  try {
    localStorage.removeItem(MY_KEY);
  } catch {}
}
export function getMyTicket(): string | null {
  try {
    return localStorage.getItem(MY_KEY);
  } catch {
    return null;
  }
}
export function setMyTicket(id: string | null) {
  try {
    if (id) localStorage.setItem(MY_KEY, id);
    else localStorage.removeItem(MY_KEY);
  } catch {}
}
