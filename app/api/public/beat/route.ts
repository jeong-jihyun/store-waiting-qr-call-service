// 로그인 없이 켜 두는 TV 화면의 '살아 있음' 신호(기기 상태용). TV 종류만 허용.
import { HttpError, handle, json, storeRef } from "@/lib/server/admin.ts";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const id = String(b.id ?? "");
    if (!storeId || !/^[\w-]{4,60}$/.test(id) || b.kind !== "TV") throw new HttpError(400, "잘못된 요청이에요.");
    const s = await storeRef(storeId).get();
    if (!s.exists) throw new HttpError(404, "매장을 찾을 수 없어요.");
    await storeRef(storeId).collection("devices").doc(id).set({ kind: "TV", name: "매장 TV 화면", detail: "TV 화면(로그인 없음)", lastSeen: Date.now() });
    return json({ ok: true });
  });
}
