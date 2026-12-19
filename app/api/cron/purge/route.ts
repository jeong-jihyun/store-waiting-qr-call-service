// 매일 새벽(한국 03:10) 자동 실행: 대기 종료 30일이 지난 손님 연락처·요청사항·알림 구독을 지운다.
// 대기번호·인원·시각 같은 통계용 값은 남긴다. Vercel Cron 이 CRON_SECRET 으로 호출.
import { FieldValue } from "firebase-admin/firestore";
import { db, handle, json, HttpError } from "@/lib/server/admin.ts";
import { kstDay } from "@/lib/server/ops.ts";

export const RETENTION_DAYS = 30;

export async function GET(req: Request) {
  return handle(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "허용되지 않은 요청이에요.");
    const cutoff = kstDay(Date.now() - RETENTION_DAYS * 86400000);
    let purged = 0;
    const stores = await db().collection("stores").get();
    for (const st of stores.docs) {
      const old = await st.ref.collection("waitings").where("day", "<", cutoff).get();
      const batch = db().batch();
      let n = 0;
      for (const d of old.docs) {
        if (d.get("purged")) continue;
        batch.update(d.ref, { phoneMasked: "삭제됨", phoneLast4: "", phoneHash: "", phone: FieldValue.delete(), note: "", pushSub: FieldValue.delete(), purged: true, purgedAt: Date.now() });
        if (++n >= 400) break;
      }
      if (n) {
        await batch.commit();
        purged += n;
        await st.ref.collection("audit").add({ at: Date.now(), uid: "system", name: "자동 파기", action: "개인정보 파기", detail: `${cutoff} 이전 대기 ${n}건의 연락처·요청사항 삭제` });
      }
    }
    return json({ ok: true, cutoff, purged });
  });
}
