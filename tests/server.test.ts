import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../lib/queue.ts";
import type { Waiting } from "../lib/queue.ts";
import { planJoin, kstDay, buildBoard, settle } from "../lib/server/ops.ts";
import type { StoreDoc } from "../lib/server/ops.ts";

const NOW = Date.UTC(2026, 11, 18, 3, 0); // 금요일 12:00 KST
const store = (): StoreDoc => ({ settings: { ...DEFAULT_SETTINGS }, nextNumber: 5, day: kstDay(NOW), ownerUid: "u", members: { u: "MANAGER" }, createdAt: 0 });
const input = (phone: string, ticket: string) => ({ party: 2, phone, note: "", source: "QR" as const, notifyConsent: true, phoneHash: "h" + phone, ticket, storeId: "s" });

// Firestore 트랜잭션 흉내: 읽은 버전이 커밋 때 바뀌었으면 다시 실행
function runTx(db: { store: StoreDoc; v: number; list: Waiting[] }, body: (s: StoreDoc, l: Waiting[]) => { store: StoreDoc; add?: Waiting } | null, interleave?: () => void) {
  for (let i = 0; i < 5; i++) {
    const v = db.v, s = db.store, l = [...db.list];
    const r = body(s, l);
    if (interleave && i === 0) interleave();
    if (db.v !== v) continue; // 충돌 → 재시도
    if (r) { db.store = r.store; if (r.add) db.list.push(r.add); db.v++; }
    return r;
  }
  throw new Error("retry limit");
}

test("동시 접수도 번호가 겹치지 않음(트랜잭션 재시도)", () => {
  const db = { store: store(), v: 0, list: [] as Waiting[] };
  const join = (p: string, t: string) => (s: StoreDoc, l: Waiting[]) => { const r = planJoin(s, l, input(p, t), NOW); return r.ok ? { store: r.store, add: r.waiting } : null; };
  runTx(db, join("01011112222", "A"), () => runTx(db, join("01033334444", "B")));
  assert.deepEqual(db.list.map((w) => w.number).sort(), [5, 6]);
});
test("날이 바뀌면 1번부터", () => {
  const s = { ...store(), day: "2026-12-17" };
  const r = planJoin(s, [], input("01011112222", "A"), NOW);
  assert.ok(r.ok && r.waiting.number === 1 && r.store.nextNumber === 2);
});
test("같은 번호 중복 접수·휴무·일시중지 막기", () => {
  const first = planJoin(store(), [], input("01011112222", "A"), NOW);
  assert.ok(first.ok);
  const dup = planJoin(store(), [first.ok ? first.waiting : (null as never)], input("01011112222", "B"), NOW);
  assert.equal(dup.ok ? "" : dup.reason, "DUPLICATE");
  const hol = { ...store(), settings: { ...DEFAULT_SETTINGS, closedDays: [5] } };
  assert.equal((planJoin(hol, [], input("010", "C"), NOW) as { reason: string }).reason, "HOLIDAY");
  const paused = { ...store(), settings: { ...DEFAULT_SETTINGS, accept: "PAUSED" as const } };
  assert.equal((planJoin(paused, [], input("010", "C"), NOW) as { reason: string }).reason, "PAUSED");
});
test("상황판에는 전화번호가 없음", () => {
  const r = planJoin(store(), [], input("01011112222", "A"), NOW);
  const { final } = settle([], [r.ok ? r.waiting : (null as never)], DEFAULT_SETTINGS, NOW);
  const b = buildBoard(DEFAULT_SETTINGS, final, NOW);
  assert.equal(b.queue[0].status, "NOTIFIED");
  assert.ok(!JSON.stringify(b).includes("1111") && !JSON.stringify(b).includes("phone"));
  assert.ok(!JSON.stringify(b).includes('"A"'), "대기표 토큰 노출 금지");
});
import { planNotices } from "../lib/server/notify-plan.ts";
test("알림 대상: 곧 차례·호출·재호출로 바뀐 손님만", () => {
  const base = planJoin(store(), [], input("01011112222", "A"), NOW);
  const w = base.ok ? base.waiting : (null as never);
  const soon = { ...w, status: "NOTIFIED" as const };
  const called = { ...soon, status: "CALLED" as const };
  const re = { ...called, status: "RECALLED" as const, recallCount: 1 };
  assert.deepEqual(planNotices([w], [soon]).map((x) => x.kind), ["SOON"]);
  assert.deepEqual(planNotices([soon], [called]).map((x) => x.kind), ["CALL"]);
  assert.deepEqual(planNotices([called], [re]).map((x) => x.kind), ["RECALL"]);
  assert.deepEqual(planNotices([soon], [soon]), []);
});
test("접수 시간 밖이면 QR 접수 막기(직원 등록은 허용)", () => {
  const late = Date.UTC(2026, 11, 18, 13, 0); // 22:00 KST
  const r = planJoin({ ...store(), day: kstDay(late) }, [], input("01011112222", "A"), late);
  assert.equal(r.ok ? "" : r.reason, "HOURS");
  const staff = planJoin({ ...store(), day: kstDay(late) }, [], { ...input("", "B"), source: "STAFF" }, late);
  assert.ok(staff.ok);
});

import { queueScope } from "../lib/server/ops.ts";
test("24시간 영업: 접수 시간 제한 없음, 날이 바뀌어도 번호·대기 묶음 유지", () => {
  const base = store();
  const s24: StoreDoc = { ...base, settings: { ...base.settings, open24h: true, openTime: "11:00", closeTime: "12:00" }, session: "s1", day: "2000-01-01", nextNumber: 57 };
  const r = planJoin(s24, [], input("01011112222", "A"), NOW);
  assert.ok(r.ok, "시간 밖이어도 접수됨");
  if (r.ok) {
    assert.equal(r.waiting.number, 57, "날짜가 달라도 번호를 이어 감");
    assert.equal(r.waiting.session, "s1");
    assert.equal(r.waiting.day, kstDay(NOW), "기록용 날짜는 실제 날짜");
  }
  assert.deepEqual(queueScope(s24, NOW), { field: "session", value: "s1" });
  assert.deepEqual(queueScope(base, NOW), { field: "day", value: kstDay(NOW) });
});
