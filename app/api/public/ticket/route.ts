// 손님 본인 대기표로 취소·미루기(대기표 토큰이 곧 본인 확인)
import { HttpError, handle, json, storeTx } from "@/lib/server/admin.ts";
import { deferWaiting, transition } from "@/lib/queue.ts";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const ticket = String(b.ticket ?? "").toUpperCase();
    const action = String(b.action ?? "");
    if (!storeId || !/^[A-Z0-9]{12}$/.test(ticket)) throw new HttpError(400, "대기표 정보가 올바르지 않아요.");
    await storeTx(storeId, ({ store, today, now }) => {
      const w = today.find((x) => x.id === ticket);
      if (!w) throw new HttpError(404, "대기표를 찾을 수 없어요.");
      if (action === "cancel") return { list: today.map((x) => (x.id === ticket ? transition(x, "CANCELLED", "GUEST", now, "손님 취소") : x)), result: null };
      if (action === "defer") return { list: deferWaiting(today, ticket, store.settings, now), result: null };
      throw new HttpError(400, "알 수 없는 요청이에요.");
    });
    return json({ ok: true });
  });
}
