// 설정 도우미(운영 준비용): 보안 규칙 배포·연결 점검. SETUP_TOKEN 이 있어야만 동작.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSecurityRules } from "firebase-admin/security-rules";
import { db, handle, json, HttpError, rebuildBoard, storeRef } from "@/lib/server/admin.ts";
import { DEFAULT_SETTINGS } from "@/lib/queue.ts";
import { kstDay } from "@/lib/server/ops.ts";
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
    // 배포 후 자동 점검용 임시 매장(점검 끝나면 testDelete 로 지움)
    if (op === "testStore") {
      const id = "selftest";
      await storeRef(id).set({ settings: { ...DEFAULT_SETTINGS, storeName: "점검용 매장(곧 삭제)", accept: "OPEN" }, nextNumber: 1, day: kstDay(Date.now()), ownerUid: "", members: {}, createdAt: Date.now() });
      await rebuildBoard(id);
      return json({ ok: true, storeId: id });
    }
    if (op === "testNotices") {
      const snap = await storeRef("selftest").collection("notifications").orderBy("at", "desc").limit(10).get();
      return json({ ok: true, list: snap.docs.map((d) => d.data()) });
    }
    if (op === "testDelete") {
      await db().recursiveDelete(storeRef("selftest"));
      await db().collection("_health").doc("ping").delete();
      return json({ ok: true });
    }
    throw new HttpError(400, "unknown op");
  });
}
