"use client";
import { useEffect, useState } from "react";
import { CALLING, FINISHED, STATUS_LABEL, estimateWait, isValidPhone } from "@/lib/queue.ts";
import { addWaiting, getMyTicket, guestCancel, guestDefer, setMyTicket, useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, Loading, Logo, Sheet, StatusChip, hm, mins, toast } from "@/components/ui.tsx";

export default function GuestPage() {
  const s = useDemo();
  const [mine, setMine] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setMine(getMyTicket());
    setReady(true);
  }, []);
  if (!s || !ready) return <Loading />;
  const w = mine ? s.waitings.find((x) => x.id === mine) : undefined;
  return (
    <div className="guest">
      <div className="guest-wrap">
        <div className="guest-head">
          <Logo />
          <div style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: "block" }}>{s.settings.storeName}</b>
            <span className="sub small">곧차례 대기 접수 · 체험 화면</span>
          </div>
        </div>
        {w ? (
          <Ticket id={w.id} onDone={() => { setMyTicket(null); setMine(null); }} />
        ) : (
          <JoinForm onJoined={(id) => { setMyTicket(id); setMine(id); }} />
        )}
      </div>
    </div>
  );
}

function JoinForm({ onJoined }: { onJoined: (id: string) => void }) {
  const s = useDemo()!;
  const [party, setParty] = useState(2);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [privacy, setPrivacy] = useState(false);
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState<{ phone?: string; privacy?: string; form?: string }>({});
  const closed = s.settings.accept !== "OPEN";

  const submit = () => {
    const e: typeof err = {};
    if (!isValidPhone(phone)) e.phone = "휴대폰 번호를 정확히 입력해 주세요. (예: 010-1234-5678)";
    if (!privacy) e.privacy = "개인정보 처리 안내를 확인해 주세요.";
    setErr(e);
    if (e.phone || e.privacy) return;
    const r = addWaiting({ party, phone, note, source: "QR", notifyConsent: notify });
    if (r.ok) {
      toast(`${r.waiting.number}번으로 접수됐어요`);
      return onJoined(r.waiting.id);
    }
    if (r.reason === "DUPLICATE" && r.waiting) {
      toast(`이미 ${r.waiting.number}번으로 기다리고 있어요`);
      return onJoined(r.waiting.id);
    }
    setErr({ form: r.reason === "FULL" ? "지금은 대기가 가득 찼어요. 잠시 후 다시 시도해 주세요." : "지금은 접수를 받지 않아요." });
  };

  if (closed)
    return (
      <section className="card stack">
        <h2 style={{ fontSize: 20 }}>{s.settings.accept === "PAUSED" ? "잠시 접수를 멈췄어요" : "오늘 접수가 마감됐어요"}</h2>
        <p className="sub">매장 직원에게 문의해 주세요. 접수 시간 {s.settings.openTime}~{s.settings.closeTime}</p>
      </section>
    );

  return (
    <section className="card stack">
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 800 }}>줄 서지 말고 휴대폰으로 기다리세요</h2>
        <p className="sub small" style={{ marginTop: 4 }}>
          앞 {s.settings.notifyAhead}팀 남으면 알려 드려요. 호출 후 {s.settings.responseMinutes}분 안에 매장 입구로 와 주세요.
        </p>
      </div>
      <div className="field">
        <label>인원</label>
        <div className="stepper">
          <button className="icon-btn" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label="인원 줄이기">−</button>
          <b className="num">{party}명</b>
          <button className="icon-btn" onClick={() => setParty((p) => Math.min(20, p + 1))} aria-label="인원 늘리기">+</button>
        </div>
      </div>
      <div className="field">
        <label htmlFor="gp">휴대폰 번호</label>
        <input id="gp" className={`input num ${err.phone ? "error" : ""}`} inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
        {err.phone && <span className="err">{err.phone}</span>}
      </div>
      <div className="field">
        <label htmlFor="gn">요청사항(선택)</label>
        <input id="gn" className="input" maxLength={60} placeholder="예: 유아 의자" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <label className="check">
          <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
          <span>
            (필수) 개인정보 처리 안내를 확인했어요
            <br />
            <span className="sub small">수집: 휴대폰 번호·인원 / 목적: 대기 순서 안내·호출 / 보관: 대기 종료 후 매장 정책에 따라 파기</span>
          </span>
        </label>
        {err.privacy && <span className="err">{err.privacy}</span>}
        <label className="check">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span>
            (선택) 곧 차례·호출 알림 받기
            <br />
            <span className="sub small">동의하지 않으면 이 화면에서 직접 확인해 주세요.</span>
          </span>
        </label>
      </div>
      {err.form && <p className="notice small"><Icon name="alert" />{err.form}</p>}
      <button className="btn primary block" onClick={submit}>대기 접수하기</button>
      <p className="sub small">체험 화면이라 실제로 문자가 가지 않고, 번호는 가려진 형태로만 이 브라우저에 저장돼요.</p>
    </section>
  );
}

function Ticket({ id, onDone }: { id: string; onDone: () => void }) {
  const s = useDemo()!;
  const now = useNow(10000);
  const [ask, setAsk] = useState<null | "cancel" | "defer">(null);
  const w = s.waitings.find((x) => x.id === id)!;
  const est = estimateWait(s.waitings, id, s.settings);
  const calling = CALLING.includes(w.status);
  const finished = FINISHED.includes(w.status);
  const canDefer = !calling && !finished && w.deferCount < s.settings.deferLimit;

  return (
    <div className="stack">
      {calling && (
        <p className="notice" style={{ background: "var(--red-bg)", color: "var(--red)", fontWeight: 700 }}>
          <Icon name="alert" />
          지금 입장할 차례예요! {s.settings.responseMinutes}분 안에 매장 입구로 와 주세요. (호출 {hm(w.calledAt)})
        </p>
      )}
      {w.status === "NOTIFIED" && (
        <p className="notice"><Icon name="info" />곧 차례예요. 매장 근처에서 기다려 주세요.</p>
      )}
      <section className="card ticket">
        <StatusChip status={w.status} />
        <div className="big num" style={{ marginTop: 10 }}>{w.number}번</div>
        <p className="sub">{w.party}명 · {hm(w.createdAt)} 접수</p>
        {!finished && !calling && (
          <div className="ticket-stats">
            <div className="metric"><b className="num">{est.ahead}팀</b><span>내 앞</span></div>
            <div className="metric"><b className="num">약 {est.minutes}분</b><span>예상(추정)</span></div>
          </div>
        )}
        {!finished && !calling && (
          <p className="sub small" style={{ marginTop: 10 }}>
            {hm(now)} 기준 · {est.basis} 바탕 추정값이며 입장 시간을 보장하지 않아요.
          </p>
        )}
        {finished && (
          <p style={{ marginTop: 12 }}>
            {w.status === "ENTERED" ? "입장이 완료됐어요. 맛있게 드세요!" : w.status === "CANCELLED" ? "대기가 취소됐어요." : "호출에 응답이 없어 대기가 종료됐어요. 직원에게 문의해 주세요."}
          </p>
        )}
      </section>
      {!finished && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button className="btn" disabled={!canDefer} onClick={() => setAsk("defer")}>
            순서 미루기
          </button>
          <button className="btn danger" onClick={() => setAsk("cancel")}>
            대기 취소
          </button>
        </div>
      )}
      {finished && (
        <button className="btn primary block" onClick={onDone}>
          새로 접수하기
        </button>
      )}
      <p className="sub small" style={{ textAlign: "center" }}>
        이 화면을 켜 두면 상태가 바로 바뀌어요 · {STATUS_LABEL[w.status]} {mins(w.events.at(-1)!.at, now)}분 전 변경
      </p>
      <Sheet open={ask === "defer"} onClose={() => setAsk(null)} title="순서를 미룰까요?">
        <p className="sub">
          뒤로 {s.settings.deferSteps}팀 이동해요. 미루기는 {s.settings.deferLimit}회만 가능하고 되돌릴 수 없어요.
        </p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button
            className="btn primary"
            onClick={() => {
              setAsk(null);
              try {
                guestDefer(id);
                toast(`뒤로 ${s.settings.deferSteps}팀 미뤘어요`);
              } catch (e) {
                toast((e as Error).message);
              }
            }}
          >
            미루기
          </button>
        </div>
      </Sheet>
      <Sheet open={ask === "cancel"} onClose={() => setAsk(null)} title="대기를 취소할까요?">
        <p className="sub">취소하면 순서가 사라지고 되돌릴 수 없어요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button
            className="btn primary"
            onClick={() => {
              setAsk(null);
              try {
                guestCancel(id);
                toast("대기를 취소했어요");
              } catch (e) {
                toast((e as Error).message);
              }
            }}
          >
            대기 취소
          </button>
        </div>
      </Sheet>
    </div>
  );
}
