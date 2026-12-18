"use client";
import { useState } from "react";
import { CALLING, isValidPhone, queueOrder } from "@/lib/queue.ts";
import { addWaiting, callWaiting, useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, Loading, ScreenHead, Sheet, hm, mins, toast } from "@/components/ui.tsx";
import { WaitingActions, WaitingRow } from "@/components/WaitingRow.tsx";

export default function StorePage() {
  const s = useDemo();
  const now = useNow(10000);
  const [adding, setAdding] = useState(false);
  if (!s) return <Loading />;
  const order = queueOrder(s.waitings);
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (a.calledAt ?? 0) - (b.calledAt ?? 0));
  const next = order[0];

  return (
    <main className="page">
      <ScreenHead
        title="매장 호출"
        sub={`${s.settings.storeName} · 대기 ${order.length}팀`}
        right={
          <button className="btn sm" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            현장 등록
          </button>
        }
      />
      {s.settings.accept !== "OPEN" && (
        <p className="notice small" style={{ marginBottom: 16 }}>
          <Icon name="info" />
          지금 QR 신규 접수가 {s.settings.accept === "PAUSED" ? "일시중지" : "마감"} 상태예요(관리자 화면에서 변경).
        </p>
      )}

      <div className="stack">
        {calling.map((w) => {
          const el = mins(w.calledAt!, now);
          const over = el >= s.settings.responseMinutes;
          return (
            <section key={w.id} className="card now-calling">
              <span className="chip red">{w.status === "RECALLED" ? "재호출 중" : "호출 중"}</span>
              <div className="big num" style={{ marginTop: 8 }}>{w.number}번</div>
              <p className="sub">
                {w.party}명 · {hm(w.calledAt)} 호출 · {el}분 지남
              </p>
              {over && (
                <p className="small" style={{ color: "var(--red)", marginTop: 4 }}>
                  응답 제한 {s.settings.responseMinutes}분이 지났어요. 손님이 있는지 확인해 주세요.
                </p>
              )}
              <WaitingActions w={w} settings={s.settings} now={now} big />
            </section>
          );
        })}

        <button
          className="btn primary block next-btn"
          disabled={!next}
          onClick={() => {
            if (!next) return;
            callWaiting(next.id);
            toast(`${next.number}번을 호출했어요`);
          }}
        >
          {next ? `다음 손님 호출 · ${next.number}번 ${next.party}명` : "기다리는 손님이 없어요"}
        </button>

        <section className="card">
          <div className="card-title">
            <h2>기다리는 손님</h2>
            <span className="sub small num">{order.length}팀</span>
          </div>
          {order.length ? (
            <div className="list">
              {order.map((w, i) => (
                <WaitingRow key={w.id} w={w} settings={s.settings} now={now} ahead={i} compact />
              ))}
            </div>
          ) : (
            <p className="sub">기다리는 손님이 없어요.</p>
          )}
        </section>
      </div>
      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </main>
  );
}

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [party, setParty] = useState(2);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    if (phone && !isValidPhone(phone)) return setErr("휴대폰 번호 형식을 확인해 주세요.");
    const r = addWaiting({ party, phone, note: "", source: "STAFF", notifyConsent: false });
    if (!r.ok) return setErr(r.reason === "DUPLICATE" ? `이미 ${r.waiting?.number}번으로 대기 중이에요.` : "등록할 수 없어요.");
    toast(`${r.waiting.number}번으로 등록했어요`);
    setPhone("");
    setErr("");
    setParty(2);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="현장 손님 등록">
      <div className="stack">
        <div className="field">
          <label>인원</label>
          <div className="stepper">
            <button className="icon-btn" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label="인원 줄이기">−</button>
            <b className="num">{party}명</b>
            <button className="icon-btn" onClick={() => setParty((p) => Math.min(20, p + 1))} aria-label="인원 늘리기">+</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="ph">연락처(선택)</label>
          <input id="ph" className={`input ${err ? "error" : ""}`} inputMode="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {err && <p className="err">{err}</p>}
      </div>
      <div className="btns">
        <button className="btn" onClick={onClose}>닫기</button>
        <button className="btn primary" onClick={submit}>등록</button>
      </div>
    </Sheet>
  );
}
