// 실패한 알림 다시 보내기(직원)
import { HttpError, handle, json, memberRole, requireUser, storeRef, waitingsCol } from "@/lib/server/admin.ts";
import { deliver } from "@/lib/server/notify.ts";
import type { StoreDoc } from "@/lib/server/ops.ts";
import type { Waiting } from "@/lib/queue.ts";
import { DEFAULT_SETTINGS } from "@/lib/queue.ts";

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const st = (await storeRef(storeId).get()).data() as StoreDoc | undefined;
    if (!st || !memberRole(st, user.uid)) throw new HttpError(403, "이 매장 직원만 할 수 있어요.");
    const logRef = storeRef(storeId).collection("notifications").doc(String(b.logId ?? ""));
    const log = (await logRef.get()).data() as { waitingId: string; kind: "SOON" | "CALL" | "RECALL"; channel: "PUSH" | "SMS" } | undefined;
    if (!log) throw new HttpError(404, "발송 기록을 찾을 수 없어요.");
    const w = (await waitingsCol(storeId).doc(log.waitingId).get()).data() as Waiting | undefined;
    if (!w) throw new HttpError(404, "대기 건을 찾을 수 없어요.");
    const settings = { ...DEFAULT_SETTINGS, ...st.settings };
    await deliver(storeId, settings.storeName, settings.responseMinutes, { ...w, id: log.waitingId }, log.kind, [log.channel]);
    await logRef.update({ retried: true });
    return json({ ok: true });
  });
}
