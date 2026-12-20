"use client";
import { useState } from "react";
import { CALLING, QUEUED, STATUS_LABEL, StoreSettings, Waiting, aheadCount, formatPhone } from "@/lib/queue.ts";
import { callWaiting, changeStatus, enterByScan, useDemo } from "@/lib/data.ts";
import { Icon, Sheet, StatusChip, attempt, hm, mins } from "./ui.tsx";
import { FixTools } from "./FixTools.tsx";
import { smsHref } from "@/lib/sms.ts";

const run = (fn: () => unknown, ok: string) => attempt(fn, ok);

export function WaitingActions({ w, settings, now, compact, big }: { w: Waiting; settings: StoreSettings; now: number; compact?: boolean; big?: boolean }) {
  const sz = big ? "btn" : "btn sm";
  const [confirm, setConfirm] = useState<null | "NO_SHOW" | "CANCEL" | "ENTER">(null);
  const s = useDemo();
  const ahead = s && QUEUED.includes(w.status) ? aheadCount(s.waitings, w.id) : 0;
  const elapsed = w.calledAt ? mins(w.calledAt, now) : 0;
  return (
    <>
      <div className="actions">
        {QUEUED.includes(w.status) && (
          <>
            <button className={`${sz} danger`} onClick={() => setConfirm("CANCEL")}>
              취소
            </button>
            <button className={sz} onClick={() => run(() => enterByScan(w.id, "직원 바로 입장"), ahead ? `${w.number}번 입장 완료 · 잘못 눌렀다면 아래 '최근 처리'에서 되돌리기` : `${w.number}번 입장 완료`)}>
              입장
            </button>
            <button className={`${sz} primary`} onClick={() => run(() => callWaiting(w.id), `${w.number}번을 호출했어요`)}>
              호출
            </button>
          </>
        )}
        {CALLING.includes(w.status) && (
          <>
            <button className={sz} onClick={() => setConfirm("NO_SHOW")}>
              미응답
            </button>
            {w.status === "CALLED" && !compact && (
              <button className={sz} onClick={() => run(() => changeStatus(w.id, "RECALLED", "직원 재호출"), `${w.number}번을 다시 호출했어요`)}>
                재호출
              </button>
            )}
            <button className={`${sz} danger`} onClick={() => setConfirm("CANCEL")}>
              취소
            </button>
            <button className={`${sz} primary`} onClick={() => run(() => changeStatus(w.id, "ENTERED"), `${w.number}번 입장 완료`)}>
              입장
            </button>
          </>
        )}
      </div>
      <Sheet open={confirm === "NO_SHOW"} onClose={() => setConfirm(null)} title={`${w.number}번 미응답으로 확정할까요?`}>
        <p className="sub">
          호출 후 {elapsed}분 지났어요(응답 제한 {settings.responseMinutes}분). 시간이 지났다고 자동으로 처리하지 않아요. 매장 앞에 손님이 없는지 확인한 뒤 확정해 주세요.
        </p>
        <p className="sub small" style={{ marginTop: 8 }}>
          확정하면 이 대기 건은 종료되고, 손님이 다시 오면 새 대기로 등록해야 해요.
        </p>
        <div className="btns">
          <button className="btn" onClick={() => setConfirm(null)}>
            돌아가기
          </button>
          <button
            className="btn primary"
            onClick={() => {
              setConfirm(null);
              run(() => changeStatus(w.id, "NO_SHOW", `직원 확인 · 호출 후 ${elapsed}분`), `${w.number}번 미응답 처리`);
            }}
          >
            미응답 확정
          </button>
        </div>
      </Sheet>
      <Sheet open={confirm === "ENTER"} onClose={() => setConfirm(null)} title={`${w.number}번을 바로 입장시킬까요?`}>
        <p className="sub">아직 호출 전이고 앞에 {ahead}팀이 있어요. 호출 없이 바로 입장 처리하면 이력에 '직원 바로 입장'으로 남아요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setConfirm(null)}>
            돌아가기
          </button>
          <button
            className="btn primary"
            onClick={() => {
              setConfirm(null);
              run(() => enterByScan(w.id, "직원 바로 입장"), `${w.number}번 입장 완료`);
            }}
          >
            바로 입장
          </button>
        </div>
      </Sheet>
      <Sheet open={confirm === "CANCEL"} onClose={() => setConfirm(null)} title={`${w.number}번 대기를 취소할까요?`}>
        <p className="sub">손님 요청 등으로 대기를 취소해요. 취소한 대기는 되돌릴 수 없고, 손님이 다시 오면 새로 접수해야 해요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setConfirm(null)}>
            돌아가기
          </button>
          <button
            className="btn primary"
            onClick={() => {
              setConfirm(null);
              run(() => changeStatus(w.id, "CANCELLED", "직원 취소"), `${w.number}번 대기를 취소했어요`);
            }}
          >
            대기 취소
          </button>
        </div>
      </Sheet>
    </>
  );
}

export function WaitingRow({ w, settings, now, ahead, compact }: { w: Waiting; settings: StoreSettings; now: number; ahead?: number; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const calling = CALLING.includes(w.status);
  const over = calling && w.calledAt && mins(w.calledAt, now) >= settings.responseMinutes;
  const meta = calling
    ? `호출 ${mins(w.calledAt!, now)}분 지남${over ? " · 직원 확인 필요" : ""}`
    : QUEUED.includes(w.status)
      ? `${mins(w.createdAt, now)}분째 기다림${ahead !== undefined ? (ahead === 0 ? " · 다음 순서" : ` · 앞 ${ahead}팀`) : ""}`
      : `${hm(w.endedAt)} ${STATUS_LABEL[w.status]}`;
  return (
    <div className="row">
      <StatusChip status={w.status} />
      <div className="body" onClick={() => setOpen(true)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(true)}>
        <div className="title num ellipsis">
          {w.number}번 · {w.party}명
        </div>
        <div className={`small ellipsis ${over ? "" : "sub"}`} style={over ? { color: "var(--red)" } : undefined}>
          {meta}
          {w.note ? ` · ${w.note}` : ""}
        </div>
      </div>
      {compact && !QUEUED.includes(w.status) && !CALLING.includes(w.status) ? <span className="sub small" aria-hidden>처리 ›</span> : <WaitingActions w={w} settings={settings} now={now} compact={compact} />}
      <Sheet open={open} onClose={() => setOpen(false)} title={`${w.number}번 · ${w.party}명`}>
        <dl className="kv">
          <dt>상태</dt>
          <dd>
            <StatusChip status={w.status} />
          </dd>
          <dt>접수</dt>
          <dd className="num">
            {hm(w.createdAt)} · {w.source === "QR" ? "QR 접수" : "직원 등록"}
          </dd>
          <dt>연락처</dt>
          <dd className="num">
            {w.phone ? (
              <a href={`tel:${w.phone}`} style={{ color: "var(--brand-ink)", fontWeight: 700, textDecoration: "underline" }}>
                {formatPhone(w.phone)} · 전화 걸기
              </a>
            ) : (
              w.phoneMasked
            )}
            {w.phone && smsHref(w, settings) && (
              <a href={smsHref(w, settings)!} style={{ color: "var(--brand-ink)", fontWeight: 700, textDecoration: "underline", marginLeft: 10 }}>
                문자 보내기
              </a>
            )}
          </dd>
          <dt>알림 동의</dt>
          <dd>{w.notifyConsent ? "동의" : "미동의(화면 확인)"}</dd>
          {w.note && (
            <>
              <dt>요청사항</dt>
              <dd>{w.note}</dd>
            </>
          )}
        </dl>
        <h3 style={{ fontSize: 15, margin: "18px 0 6px" }}>처리 이력</h3>
        <ul className="timeline">
          {w.events.map((e, i) => (
            <li key={i}>
              <time className="num">{hm(e.at)}</time>
              <span>
                {STATUS_LABEL[e.to]}
                <span className="sub">
                  {" "}
                  · {e.by === "GUEST" ? "손님" : e.by === "STAFF" ? "직원" : "자동"}
                  {e.reason ? ` · ${e.reason}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <FixTools w={w} now={now} />
        {compact && (
          <div style={{ marginTop: 16 }} className="sheet-actions">
            <WaitingActions w={w} settings={settings} now={now} />
          </div>
        )}
        <div className="btns">
          <button className="btn" onClick={() => setOpen(false)}>
            <Icon name="close" />
            닫기
          </button>
        </div>
      </Sheet>
    </div>
  );
}
