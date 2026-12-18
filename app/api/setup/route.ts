// 설정 도우미(운영 준비용): 보안 규칙 배포·연결 점검. SETUP_TOKEN 이 있어야만 동작.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSecurityRules } from "firebase-admin/security-rules";
import { db, handle, json, HttpError } from "@/lib/server/admin.ts";
import { getApps } from "firebase-admin/app";

// 설정이 끝나면 Vercel 에서 SETUP_TOKEN 을 지우면 이 주소는 완전히 막힌다.
export async function GET(req: Request) {
  return handle(async () => {
    const tokenEnv = process.env.SETUP_TOKEN;
    const u = new URL(req.url);
    if (!tokenEnv || u.searchParams.get("token") !== tokenEnv) throw new HttpError(403, "허용되지 않은 요청이에요.");
    const op = u.searchParams.get("op");
    if (op === "rules") {
      db(); // 앱 초기화
      const source = await readFile(path.join(process.cwd(), "firestore.rules"), "utf8");
      const r = await getSecurityRules(getApps()[0]).releaseFirestoreRulesetFromSource(source);
      return json({ ok: true, ruleset: r.name });
    }
    if (op === "ping") {
      const t = Date.now();
      await db().collection("_health").doc("ping").set({ at: t });
      return json({ ok: true, ms: Date.now() - t });
    }
    throw new HttpError(400, "unknown op");
  });
}
