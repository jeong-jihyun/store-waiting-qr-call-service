// 지난 기록(직원): 날짜 범위(최대 31일)의 대기 요약 — 연락처 등 개인정보는 보내지 않는다
import { HttpError, handle, json, memberRole, requireUser, storeRef, waitingsCol } from "@/lib/server/admin.ts";
import type { StoreDoc } from "@/lib/server/ops.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const from = String(b.from ?? "");
    const to = String(b.to ?? "");
    if (!DAY.test(from) || !DAY.test(to) || from > to) throw new HttpError(400, "날짜를 확인해 주세요.");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 31) throw new HttpError(400, "최대 31일까지 볼 수 있어요.");
    const st = (await storeRef(storeId).get()).data() as StoreDoc | undefined;
    if (!st || !memberRole(st, user.uid)) throw new HttpError(403, "이 매장 직원만 볼 수 있어요.");
    const snap = await waitingsCol(storeId).where("day", ">=", from).where("day", "<=", to).get();
    const rows = snap.docs.map((d) => {
      const w = d.data();
      return {
        id: d.id,
        day: w.day,
        number: w.number,
        party: w.party,
        status: w.status,
        source: w.source,
        createdAt: w.createdAt,
        calledAt: w.calledAt ?? null,
        endedAt: w.endedAt ?? null,
        phoneMasked: w.purged ? "삭제됨" : w.phoneMasked,
      };
    });
    const audit = b.audit
      ? (await storeRef(storeId).collection("audit").where("at", ">=", Date.parse(from) - 9 * 3600000).orderBy("at", "desc").limit(200).get()).docs
          .map((d) => d.data())
          .filter((a) => a.at <= Date.parse(to) + 15 * 3600000)
      : [];
    return json({ rows, audit });
  });
}
