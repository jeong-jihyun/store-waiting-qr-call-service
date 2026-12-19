// 손님이 '알림 받기'를 허용하면 그 대기표에 웹 푸시 구독을 붙인다
import { HttpError, handle, json, waitingsCol } from "@/lib/server/admin.ts";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const ticket = String(b.ticket ?? "").toUpperCase();
    const sub = b.subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
    if (!storeId || !/^[A-Z0-9]{12}$/.test(ticket)) throw new HttpError(400, "대기표 정보가 올바르지 않아요.");
    if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth || sub.endpoint.length > 1000) throw new HttpError(400, "알림 구독 정보가 올바르지 않아요.");
    const ref = waitingsCol(storeId).doc(ticket);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "대기표를 찾을 수 없어요.");
    await ref.update({ pushSub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, notifyConsent: true });
    return json({ ok: true });
  });
}
