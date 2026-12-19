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
    // 매장 점검(읽기 전용, 전화번호 등 개인정보 제외): ?op=inspect&name=매장이름
    if (op === "inspect") {
      const name = (u.searchParams.get("name") ?? "").trim();
      const snap = await db().collection("stores").get();
      const out = [];
      for (const d of snap.docs) {
        const st = d.data() as { settings?: Record<string, unknown>; nextNumber?: number; day?: string; session?: string; members?: Record<string, string>; createdAt?: number };
        if (name && !String(st.settings?.storeName ?? "").includes(name)) continue;
        const w = await d.ref.collection("waitings").orderBy("createdAt", "desc").limit(30).get();
        const board = await d.ref.collection("public").doc("board").get();
        out.push({
          id: d.id,
          settings: { ...st.settings, media: st.settings?.media ? "(설정 있음)" : undefined },
          nextNumber: st.nextNumber,
          day: st.day,
          session: st.session ?? null,
          members: Object.values(st.members ?? {}),
          createdAt: st.createdAt,
          recentWaitings: w.docs.map((x) => ({ number: x.get("number"), status: x.get("status"), source: x.get("source"), day: x.get("day"), session: x.get("session") ?? null, createdAt: x.get("createdAt") })),
          boardUpdatedAt: board.get("updatedAt") ?? null,
          boardQueued: board.get("counts")?.queued ?? null,
        });
      }
      return json({ ok: true, now: Date.now(), kstDay: kstDay(Date.now()), stores: out });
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
