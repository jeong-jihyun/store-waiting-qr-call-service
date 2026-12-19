// 알림 대상 계산(순수 함수) — 상태가 '곧 차례·호출·재호출'로 바뀐 손님만 고른다
import type { Waiting } from "../queue.ts";

export type NoticeKind = "SOON" | "CALL" | "RECALL";
export const NOTICE_LABEL: Record<NoticeKind, string> = { SOON: "곧 차례", CALL: "호출", RECALL: "재호출" };

export function planNotices(before: Waiting[], after: Waiting[]): { w: Waiting; kind: NoticeKind }[] {
  const prev = new Map(before.map((w) => [w.id, w]));
  const out: { w: Waiting; kind: NoticeKind }[] = [];
  for (const w of after) {
    const p = prev.get(w.id);
    const was = p?.status;
    const recalled = w.status === "RECALLED" && (was !== "RECALLED" || (p?.recallCount ?? 0) < w.recallCount);
    if (w.status === "NOTIFIED" && was !== "NOTIFIED") out.push({ w, kind: "SOON" });
    else if (w.status === "CALLED" && was !== "CALLED") out.push({ w, kind: "CALL" });
    else if (recalled) out.push({ w, kind: "RECALL" });
  }
  return out;
}

export function noticeText(kind: NoticeKind, number: number, storeName: string, responseMinutes: number) {
  if (kind === "SOON") return { title: `${storeName} · 곧 차례예요`, body: `${number}번 손님, 곧 차례예요. 매장 근처에서 기다려 주세요.` };
  return {
    title: `${storeName} · 지금 입장해 주세요`,
    body: `${number}번 손님, ${kind === "RECALL" ? "다시 " : ""}호출했어요. ${responseMinutes}분 안에 매장 입구로 와 주세요.`,
  };
}
