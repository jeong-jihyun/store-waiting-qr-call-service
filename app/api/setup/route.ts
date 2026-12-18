// 설정 도우미(운영 준비용): 보안 규칙 배포·연결 점검. SETUP_TOKEN 이 있어야만 동작.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSecurityRules } from "firebase-admin/security-rules";
import { db, handle, json, HttpError } from "@/lib/server/admin.ts";
import { getApps } from "firebase-admin/app";

export async function POST(req: Request) {
  return handle(async () => {
    const tokenEnv = process.env.SETUP_TOKEN;
    if (!tokenEnv || req.headers.get("x-setup-token") !== tokenEnv) throw new HttpError(403, "허용되지 않은 요청이에요.");
    const { op } = await req.json().catch(() => ({ op: "" }));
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
