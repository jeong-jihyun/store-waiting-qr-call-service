// 직원 대기 처리 — 로그인 + 매장 소속 확인 후 트랜잭션으로 처리
import { HttpError, audit, handle, json, token, memberRole, requireUser, storeTx } from "@/lib/server/admin.ts";
import { CALLING, QUEUED, RejoinAt, Status, isValidPhone, markOrderNotices, moveTo, rejoin, transition, undoFinish } from "@/lib/queue.ts";
import { planJoin, sha256 } from "@/lib/server/ops.ts";

const STAFF_TO: Status[] = ["CALLED", "RECALLED", "ENTERED", "NO_SHOW", "CANCELLED"];

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const b = await req.json().catch(() => ({}));
    const storeId = String(b.storeId ?? "");
    const id = String(b.id ?? "");
    const op = String(b.op ?? "");
    const reason = String(b.reason ?? "").slice(0, 60);
    const phone = String(b.phone ?? "").replace(/\D/g, "");
    if (op === "join" && phone && !isValidPhone(phone)) throw new HttpError(400, "휴대폰 번호를 확인해 주세요.");
    const phoneHash = phone ? await sha256(`${storeId}:${phone}`) : "";
    const ticket = token();

    const result = await storeTx(storeId, ({ store, today, now }) => {
      if (!memberRole(store, user.uid)) throw new HttpError(403, "이 매장 직원만 처리할 수 있어요.");
      const by = `${user.name || user.email || "직원"}`;
      const w = today.find((x) => x.id === id);
      const need = () => {
        if (!w) throw new HttpError(404, "대기 건을 찾을 수 없어요. 화면을 새로 고쳐 주세요.");
        return w;
      };
      const patch = (fn: (x: typeof today[number]) => typeof today[number]) => today.map((x) => (x.id === id ? fn(x) : x));
      switch (op) {
        case "join": {
          const p = planJoin(store, today, { party: Number(b.party), phone, note: String(b.note ?? ""), source: "STAFF", notifyConsent: false, phoneHash, ticket, storeId }, now);
          if (!p.ok) throw new HttpError(409, p.reason === "DUPLICATE" ? `이미 ${p.existing?.number}번으로 대기 중이에요.` : "등록할 수 없어요.");
          // 대기 없이 온 손님: 등록과 동시에 입장 처리(기록용)
          const added = b.enterNow ? transition(transition(p.waiting, "CALLED", "STAFF", now, "바로 입장"), "ENTERED", "STAFF", now, `대기 없이 바로 입장 · ${by}`) : p.waiting;
          return { list: [...today, { ...added, day: p.waiting.day }], store: p.store, result: { number: p.waiting.number } };
        }
        case "status": {
          const to = String(b.to) as Status;
          if (!STAFF_TO.includes(to)) throw new HttpError(400, "알 수 없는 상태예요.");
          const cur = need();
          return {
            list: patch((x) => {
              const base = to === "CALLED" && x.status === "DEFERRED" ? transition(x, "WAITING", "STAFF", now) : x;
              return transition(base, to, "STAFF", now, [reason, by].filter(Boolean).join(" · "));
            }),
            result: { number: cur.number },
          };
        }
        case "scan": {
          const cur = need();
          return {
            list: patch((x) => {
              let y = x;
              if (y.status === "DEFERRED") y = transition(y, "WAITING", "STAFF", now);
              if (QUEUED.includes(y.status)) y = transition(y, "CALLED", "STAFF", now, "스캔 입장");
              if (!CALLING.includes(y.status)) return transition(y, "ENTERED", "STAFF", now); // 규칙 위반 시 409
              const src = String(b.source ?? "");
              return transition(y, "ENTERED", "STAFF", now, `${src.startsWith("직원") ? src : `대기표 스캔(${src})`} · ${by}`);
            }),
            result: { number: cur.number },
          };
        }
        case "undo":
          return { list: markOrderNotices(today, patch((x) => undoFinish(x, now, `${reason} · ${by}`)), now, id), result: { number: need().number } };
        case "rejoin":
          return { list: markOrderNotices(today, rejoin(today, id, String(b.at) as RejoinAt, now, `${reason} · ${by}`), now, id), result: { number: need().number } };
        case "move":
          return { list: markOrderNotices(today, moveTo(today, id, Number(b.index), now, reason ? `${reason} · ${by}` : ""), now, id), result: { number: need().number } };
        default:
          throw new HttpError(400, "알 수 없는 요청이에요.");
      }
    });
    // 순서를 바꾸는 조정은 감사 기록에 남긴다
    const AUDIT: Record<string, string> = { undo: "처리 되돌리기", rejoin: "미응답 다시 넣기", move: "순서 옮기기" };
    if (AUDIT[op] || (op === "status" && ["NO_SHOW", "CANCELLED"].includes(String(b.to))))
      await audit(storeId, user, AUDIT[op] ?? (b.to === "NO_SHOW" ? "미응답 확정" : "직원 취소"), `${(result as { number?: number } | null)?.number ?? "?"}번 ${reason}`.trim());
    return json({ ok: true, ...(result ?? {}) });
  });
}
