"use client";
// 1단계 체험용 데이터 저장소 — 이 브라우저(localStorage)에만 저장된다.
// 2~4단계에서 같은 함수 이름을 유지한 채 Firestore + 서버 API로 바꾼다.
import { useEffect, useState, useSyncExternalStore } from "react";
import {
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
} from "./queue.ts";

const KEY = "nextcall-demo-v1";
const MY_KEY = "nextcall-my-ticket";

export interface DemoState {
  settings: StoreSettings;
  waitings: Waiting[];
  nextNumber: number;
  day: string;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

let seq = 0;
const uid = () => `w${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function make(
  number: number,
  party: number,
  phone: string,
  createdAt: number,
  path: [Status, number][],
  extra: Partial<Waiting> = {}
): Waiting {
  const m = maskPhone(phone);
  let w: Waiting = {
    id: uid(),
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

/** 지금 시각 기준으로 오늘 하루 운영 예시 데이터를 만든다(모두 가상 데이터) */
export function seed(): DemoState {
  const now = Date.now();
  const min = 60000;
  const ago = (m: number) => now - m * min;
  const list: Waiting[] = [];
  let n = 1;
  // 끝난 건들(입장·취소·미응답)
  const ends: Status[] = ["ENTERED", "ENTERED", "ENTERED", "CANCELLED", "ENTERED", "ENTERED", "NO_SHOW", "ENTERED", "ENTERED", "CANCELLED", "ENTERED", "ENTERED", "ENTERED", "ENTERED"];
  const parties = [2, 4, 2, 3, 1, 2, 4, 2, 3, 2, 2, 1, 2, 4];
  const finished: [number, number, Status][] = ends.map((e, i) => [130 - i * 6, parties[i], e]);
  for (const [m, p, end] of finished) {
    const created = ago(m);
    const path: [Status, number][] = [[ "NOTIFIED", created + 8 * min ]];
    if (end === "CANCELLED") path.push(["CANCELLED", created + 10 * min]);
    else {
      path.push(["CALLED", created + 16 * min]);
      path.push([end, created + (end === "NO_SHOW" ? 23 : 19) * min]);
    }
    list.push(make(n++, p, `0105555${String(1000 + n * 37).slice(-4)}`, created, path));
  }
  // 호출 중 1팀(3분 경과)
  list.push(make(n++, 4, "01041232481", ago(40), [["NOTIFIED", ago(20)], ["CALLED", ago(3)]]));
  // 대기 중
  const queued: [number, number, string][] = [
    [33, 2, "유아 의자 부탁드려요"], [28, 3, ""], [22, 2, ""], [17, 1, ""], [12, 5, "창가 자리 희망"], [6, 2, ""],
  ];
  for (const [m, p, note] of queued) {
    list.push(make(n++, p, `0107777${String(2000 + n * 53).slice(-4)}`, ago(m), [], { note, source: m === 17 ? "STAFF" : "QR" }));
  }
  const s = { ...DEFAULT_SETTINGS };
  return { settings: s, waitings: applyAutoNotify(list, s, now), nextNumber: n, day: today() };
}

// ---- 외부 저장소(useSyncExternalStore) ----
let state: DemoState | null = null;
const listeners = new Set<() => void>();

function load(): DemoState {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.day === today() && parsed.waitings) {
        state = { ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } };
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
  // 다른 탭(손님 화면 ↔ 직원 화면)에서 바뀐 내용을 바로 반영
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

export function useDemo(): DemoState | null {
  return useSyncExternalStore(
    subscribe,
    () => load(),
    () => null
  );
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
  const cur = load();
  const next = fn(cur, now);
  set({ ...next, waitings: applyAutoNotify(next.waitings, next.settings, now) });
}

export function changeStatus(id: string, to: Status, reason?: string) {
  update((s, now) => ({
    ...s,
    waitings: s.waitings.map((w) => (w.id === id ? transition(w, to, "STAFF", now, reason) : w)),
  }));
}

/** 호출: 호출 전 상태에서만. 곧 차례가 아니어도 직원이 직접 호출할 수 있다 */
export function callWaiting(id: string) {
  update((s, now) => ({
    ...s,
    waitings: s.waitings.map((w) => {
      if (w.id !== id) return w;
      const base = w.status === "DEFERRED" ? transition(w, "WAITING", "STAFF", now) : w;
      return transition(base, "CALLED", "STAFF", now);
    }),
  }));
}

export interface NewWaitingInput {
  party: number;
  phone: string;
  note: string;
  source: "QR" | "STAFF";
  notifyConsent: boolean;
}

export type AddResult =
  | { ok: true; waiting: Waiting }
  | { ok: false; reason: "CLOSED" | "PAUSED" | "FULL" | "DUPLICATE"; waiting?: Waiting };

export function addWaiting(input: NewWaitingInput): AddResult {
  const s = load();
  if (input.source === "QR" && s.settings.accept !== "OPEN") return { ok: false, reason: s.settings.accept as "CLOSED" | "PAUSED" };
  const active = s.waitings.filter((w) => [...QUEUED, ...CALLING].includes(w.status));
  if (input.source === "QR" && active.filter((w) => QUEUED.includes(w.status)).length >= s.settings.maxQueue)
    return { ok: false, reason: "FULL" };
  const m = maskPhone(input.phone || "00000000000");
  if (input.phone) {
    const dup = active.find((w) => w.phoneLast4 === m.last4 && w.phoneMasked === m.masked);
    if (dup) return { ok: false, reason: "DUPLICATE", waiting: dup };
  }
  const now = Date.now();
  const order = queueOrder(s.waitings);
  const w: Waiting = {
    id: uid(),
    number: s.nextNumber,
    party: input.party,
    phoneMasked: input.phone ? m.masked : "연락처 없음",
    phoneLast4: input.phone ? m.last4 : "",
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
  update((cur) => ({ ...cur, waitings: [...cur.waitings, w], nextNumber: cur.nextNumber + 1 }));
  return { ok: true, waiting: w };
}

export function guestCancel(id: string) {
  update((s, now) => ({
    ...s,
    waitings: s.waitings.map((w) => (w.id === id ? transition(w, "CANCELLED", "GUEST", now, "손님 취소") : w)),
  }));
}

export function guestDefer(id: string) {
  update((s, now) => ({ ...s, waitings: deferWaiting(s.waitings, id, s.settings, now) }));
}

export function saveSettings(patch: Partial<StoreSettings>) {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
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
