import { test } from "node:test";
import assert from "node:assert/strict";
import type { Waiting } from "../lib/queue.ts";
import { undoFinish, rejoin, moveTo, markOrderNotices, queueOrder, parseTicket, DEFAULT_SETTINGS, transition, canTransition, applyAutoNotify, deferWaiting, aheadCount, summarize, TransitionError } from "../lib/queue.ts";

const mk = (n: number): Waiting => ({ id: `w${n}`, storeId: "s1", ticket: `T${n}`, number: n, party: 2, phoneMasked: "", phoneLast4: "", note: "", source: "QR", status: "WAITING", sortKey: n * 1000, createdAt: n, recallCount: 0, deferCount: 0, notifyConsent: true, events: [] });

test("허용되지 않은 전이는 409 오류", () => {
  assert.equal(canTransition("ENTERED", "CALLED"), false);
  assert.equal(canTransition("CALLED", "CANCELLED"), true); // 호출 중에도 직원이 취소 가능
  assert.throws(() => transition({ ...mk(1), status: "NO_SHOW" }, "CALLED", "STAFF", 0), TransitionError);
});
test("호출 후 입장은 종료 시각 기록", () => {
  const w = transition(transition(mk(1), "CALLED", "STAFF", 10), "ENTERED", "STAFF", 20);
  assert.equal(w.calledAt, 10); assert.equal(w.endedAt, 20); assert.equal(w.events.length, 2);
});
test("곧 차례 자동 알림은 앞 2팀까지만, 자동 호출 없음", () => {
  const list = applyAutoNotify([mk(1), mk(2), mk(3), mk(4)], DEFAULT_SETTINGS, 0);
  assert.deepEqual(list.map((w) => w.status), ["NOTIFIED", "NOTIFIED", "WAITING", "WAITING"]);
});
test("미루기: 뒤로 2팀, 1회 제한", () => {
  const list = [mk(1), mk(2), mk(3), mk(4)];
  const after = deferWaiting(list, "w1", DEFAULT_SETTINGS, 0);
  assert.equal(aheadCount(after, "w1"), 2);
  assert.throws(() => deferWaiting(after, "w1", DEFAULT_SETTINGS, 0));
});
test("집계 합계가 일치", () => {
  const list = [mk(1), { ...mk(2), status: "ENTERED" as const }, { ...mk(3), status: "NO_SHOW" as const }, { ...mk(4), status: "CALLED" as const }];
  const s = summarize(list);
  assert.equal(s.queued + s.calling + s.entered + s.cancelled + s.noShow, s.total);
});
test("대기표 토큰 읽기", () => {
  assert.equal(parseTicket("https://nextcall-waiting.vercel.app/guest?s=a&t=AbC123xyz9"), "ABC123XYZ9");
  assert.equal(parseTicket("NC:Q7W8E9R0T1"), "Q7W8E9R0T1");
  assert.equal(parseTicket("  Q7W8E9R0T1\n"), "Q7W8E9R0T1");
  assert.equal(parseTicket("ㅂㅈㄷ"), null);
});
test("잘못 누른 입장 되돌리기 → 호출 중으로, 10분 지나면 불가", () => {
  const w = transition(transition(mk(1), "CALLED", "STAFF", 0), "ENTERED", "STAFF", 1000);
  assert.equal(undoFinish(w, 2000, "실수").status, "CALLED");
  assert.throws(() => undoFinish(w, 1000 + 11 * 60000, "실수"));
});
test("미응답 손님 다음 순서로 다시 넣기", () => {
  const ns = transition(transition(mk(9), "CALLED", "STAFF", 0), "NO_SHOW", "STAFF", 1);
  const list = rejoin([mk(1), mk(2), mk(3), ns], "w9", "NEXT", 5, "늦게 도착");
  assert.deepEqual(queueOrder(list).map((w) => w.number), [1, 9, 2, 3]);
});
test("순서 옮기기 + 밀린 손님 표시", () => {
  const before = [mk(1), mk(2), mk(3), mk(4)];
  const after = markOrderNotices(before, moveTo(before, "w4", 0, 1, "좌석 사정"), 1, "w4");
  assert.deepEqual(queueOrder(after).map((w) => w.number), [4, 1, 2, 3]);
  assert.deepEqual(after.filter((w) => w.orderNotice).map((w) => w.number), [1, 2, 3]);
  assert.throws(() => moveTo(before, "w2", 0, 1, " "));
});
