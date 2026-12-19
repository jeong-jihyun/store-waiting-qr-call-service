import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { HttpError, memberRole, requireUser, storeRef } from "@/lib/server/admin.ts";
import type { StoreDoc } from "@/lib/server/ops.ts";

export const runtime = "nodejs";

/** TV 영상·사진 올리기: 파일은 브라우저 → Vercel Blob 으로 바로 가고, 여기서는 매장 관리자인지 확인 후 업로드 허가만 내준다 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) return Response.json({ error: "잘못된 요청이에요." }, { status: 400 });
  try {
    const res = await handleUpload({
      request: req,
      body,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const user = await requireUser(req);
        const storeId = String(JSON.parse(clientPayload || "{}").storeId ?? "");
        const snap = await storeRef(storeId).get();
        if (!snap.exists) throw new HttpError(404, "매장을 찾을 수 없어요.");
        if (memberRole(snap.data() as StoreDoc, user.uid) !== "MANAGER") throw new HttpError(403, "매장 관리자만 올릴 수 있어요.");
        if (!pathname.startsWith(`media/${storeId}/`)) throw new HttpError(400, "잘못된 파일 위치예요.");
        return {
          allowedContentTypes: ["video/mp4", "video/webm", "video/quicktime", "image/jpeg", "image/png", "image/webp", "image/gif"],
          maximumSizeInBytes: 300 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return Response.json(res);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    return Response.json({ error: (e as Error).message || "올리지 못했어요." }, { status });
  }
}
