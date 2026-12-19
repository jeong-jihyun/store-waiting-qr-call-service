import { del } from "@vercel/blob";
import { HttpError, handle, json, memberRole, requireUser, storeRef } from "@/lib/server/admin.ts";
import type { StoreDoc } from "@/lib/server/ops.ts";

export const runtime = "nodejs";

/** 목록에서 뺀 올린 파일 지우기(우리 저장소의 해당 매장 파일만) */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const url = String(b.url ?? "");
    const snap = await storeRef(storeId).get();
    if (!snap.exists) throw new HttpError(404, "매장을 찾을 수 없어요.");
    if (memberRole(snap.data() as StoreDoc, user.uid) !== "MANAGER") throw new HttpError(403, "매장 관리자만 지울 수 있어요.");
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      throw new HttpError(400, "잘못된 주소예요.");
    }
    if (!u.hostname.endsWith(".public.blob.vercel-storage.com") || !u.pathname.startsWith(`/media/${storeId}/`)) return json({ ok: true, skipped: true });
    await del(url);
    return json({ ok: true });
  });
}
