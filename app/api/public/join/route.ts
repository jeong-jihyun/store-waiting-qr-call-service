// 손님 QR 접수(로그인 없음). 번호 발급은 트랜잭션으로 한 번에 하나씩.
import { HttpError, handle, json, token, storeTx } from "@/lib/server/admin.ts";
import { planJoin, sha256 } from "@/lib/server/ops.ts";
import type { JoinError } from "@/lib/server/ops.ts";
import type { Waiting } from "@/lib/queue.ts";

type JoinResult = { ok: true; waiting: Waiting } | { ok: false; reason: JoinError; existing?: Waiting };
import { isValidPhone } from "@/lib/queue.ts";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const phone = String(b.phone ?? "").replace(/\D/g, "");
    if (!storeId) throw new HttpError(400, "매장 정보가 없어요.");
    if (!isValidPhone(phone)) throw new HttpError(400, "휴대폰 번호를 확인해 주세요.");
    if (b.privacy !== true) throw new HttpError(400, "개인정보 처리 안내 확인이 필요해요.");
    const phoneHash = await sha256(`${storeId}:${phone}`);
    const ticket = token();
    const r = await storeTx<JoinResult>(storeId, ({ store, today, now }) => {
      const p = planJoin(store, today, { party: Number(b.party), phone, note: String(b.note ?? ""), source: "QR", notifyConsent: !!b.notifyConsent, phoneHash, ticket, storeId }, now);
      if (!p.ok) return { result: p };
      return { list: [...today, p.waiting], store: p.store, result: p };
    });
    if (!r.ok) return json({ error: r.reason, ticket: r.existing?.ticket, number: r.existing?.number }, r.reason === "DUPLICATE" ? 200 : 409);
    return json({ ticket: r.waiting.ticket, number: r.waiting.number });
  });
}
