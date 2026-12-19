// 서버(트랜잭션 안)에서 쓰는 순수 계산 — Firestore 없이 시험할 수 있게 분리
import type { StoreSettings, Waiting } from "../queue.ts";
import {
  CALLING,
  FINISHED,
  QUEUED,
  applyAutoNotify,
  withinHours,
  maskPhone,
  queueOrder,
  turnMinutes,
} from "../queue.ts";

export interface StoreDoc {
  settings: StoreSettings;
  nextNumber: number;
  day: string; // 번호가 매겨진 날(KST)
  session?: string; // 24시간 영업 매장의 현재 번호 묶음(번호 다시 시작할 때만 바뀜)
  ownerUid: string;
  members: Record<string, "MANAGER" | "STAFF">;
  createdAt: number;
}

/** 지금 다루는 대기 묶음: 24시간 매장은 session, 일반 매장은 오늘 날짜(KST) */
export function queueScope(store: Pick<StoreDoc, "settings" | "session">, now: number): { field: "session" | "day"; value: string } {
  return store.settings.open24h && store.session ? { field: "session", value: store.session } : { field: "day", value: kstDay(now) };
}

/** 한국 시간 기준 날짜 */
export function kstDay(now: number) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
export function kstWeekday(now: number) {
  return new Date(now + 9 * 3600000).getUTCDay();
}
export function kstMinutes(now: number) {
  const d = new Date(now + 9 * 3600000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export interface JoinInput {
  party: number;
  phone: string;
  note: string;
  source: "QR" | "STAFF";
  notifyConsent: boolean;
}
export type JoinError = "CLOSED" | "PAUSED" | "FULL" | "DUPLICATE" | "HOLIDAY" | "HOURS" | "INVALID";

export async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 대기 접수 계산. store·오늘 대기 목록은 트랜잭션 안에서 읽은 값이어야 한다.
 * 번호는 store.nextNumber 에서 하나만 꺼내므로, 동시에 접수해도 트랜잭션 재시도로 중복이 생기지 않는다.
 */
export function planJoin(
  store: StoreDoc,
  today: (Waiting & { phoneHash?: string })[],
  input: JoinInput & { phoneHash: string; ticket: string; storeId: string },
  now: number
): { ok: true; waiting: Waiting & { phoneHash: string; day: string; session: string }; store: StoreDoc } | { ok: false; reason: JoinError; existing?: Waiting } {
  const day = kstDay(now);
  if (!Number.isInteger(input.party) || input.party < 1 || input.party > 20) return { ok: false, reason: "INVALID" };
  if (input.source === "QR") {
    if (store.settings.closedDays.includes(kstWeekday(now))) return { ok: false, reason: "HOLIDAY" };
    if (store.settings.accept !== "OPEN") return { ok: false, reason: store.settings.accept as "CLOSED" | "PAUSED" };
    if (!withinHours(store.settings, kstMinutes(now))) return { ok: false, reason: "HOURS" };
    if (today.filter((w) => QUEUED.includes(w.status)).length >= store.settings.maxQueue) return { ok: false, reason: "FULL" };
  }
  if (input.phone) {
    const dup = today.find((w) => !FINISHED.includes(w.status) && w.phoneHash === input.phoneHash);
    if (dup) return { ok: false, reason: "DUPLICATE", existing: dup };
  }
  const scope = queueScope(store, now);
  // 24시간 매장은 날짜가 바뀌어도 번호를 이어 간다(직원이 '번호 다시 시작'을 누를 때만 1번)
  const number = scope.field === "session" || store.day === day ? store.nextNumber : 1;
  const m = maskPhone(input.phone || "00000000000");
  const order = queueOrder(today);
  const waiting = {
    id: input.ticket,
    ticket: input.ticket,
    storeId: input.storeId,
    number,
    party: input.party,
    phoneMasked: input.phone ? m.masked : "연락처 없음",
    phoneLast4: input.phone ? m.last4 : "",
    phoneHash: input.phone ? input.phoneHash : "",
    ...(input.phone ? { phone: input.phone.replace(/\D/g, "") } : {}),
    note: input.note.trim().slice(0, 60),
    source: input.source,
    status: "WAITING" as const,
    sortKey: (order.at(-1)?.sortKey ?? 0) + 1000,
    createdAt: now,
    recallCount: 0,
    deferCount: 0,
    notifyConsent: input.notifyConsent,
    // 동의 기록: 개인정보 안내 확인 시각(손님 접수만)
    ...(input.source === "QR" ? { privacyAgreedAt: now } : {}),
    events: [{ from: null, to: "WAITING" as const, at: now, by: input.source === "QR" ? ("GUEST" as const) : ("STAFF" as const) }],
    day,
    session: scope.value,
  };
  return { ok: true, waiting, store: { ...store, nextNumber: number + 1, day } };
}

/** 곧 차례 자동 표시까지 적용하고, 바뀐 문서만 골라낸다 */
export function settle(before: Waiting[], after: Waiting[], settings: StoreSettings, now: number) {
  const final = applyAutoNotify(after, settings, now);
  const prev = new Map(before.map((w) => [w.id, JSON.stringify(w)]));
  const changed = final.filter((w) => prev.get(w.id) !== JSON.stringify(w));
  return { final, changed };
}

/** 손님·TV가 로그인 없이 보는 공개 상황판(전화번호 등 개인정보 없음) */
export interface Board {
  storeName: string;
  settings: StoreSettings;
  // 대기표 토큰(id)은 절대 넣지 않는다 — 공개 문서라 누구나 읽을 수 있음
  queue: { number: number; party: number; status: string; createdAt: number }[];
  calling: { number: number; calledAt: number }[];
  turnMinutes: number;
  turnBasis: string;
  counts: { total: number; queued: number; calling: number; entered: number };
  updatedAt: number;
}

export function buildBoard(settings: StoreSettings, today: Waiting[], now: number): Board {
  const order = queueOrder(today);
  const t = turnMinutes(today, settings);
  return {
    storeName: settings.storeName,
    settings,
    queue: order.map((w) => ({ number: w.number, party: w.party, status: w.status, createdAt: w.createdAt })),
    calling: today.filter((w) => CALLING.includes(w.status)).map((w) => ({ number: w.number, calledAt: w.calledAt ?? now })),
    turnMinutes: t.minutes,
    turnBasis: t.basis,
    counts: {
      total: today.length,
      queued: order.length,
      calling: today.filter((w) => CALLING.includes(w.status)).length,
      entered: today.filter((w) => w.status === "ENTERED").length,
    },
    updatedAt: now,
  };
}
