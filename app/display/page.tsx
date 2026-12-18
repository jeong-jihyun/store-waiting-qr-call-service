"use client";
import { CALLING, queueOrder, turnMinutes } from "@/lib/queue.ts";
import { useDemo, useNow } from "@/lib/demoStore.ts";
import { Logo, hm } from "@/components/ui.tsx";

export default function DisplayPage() {
  const s = useDemo();
  const now = useNow(10000);
  if (!s) return <div className="tv" />;
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (b.calledAt ?? 0) - (a.calledAt ?? 0));
  const order = queueOrder(s.waitings);
  const soon = order.slice(0, s.settings.notifyAhead);
  const newWait = (order.length + (calling.length ? 1 : 0)) * turnMinutes(s.waitings, s.settings).minutes;

  return (
    <main className="tv">
      <header className="tv-head">
        <Logo />
        <b className="ellipsis">{s.settings.storeName}</b>
        <span className="tv-label num">{hm(now)}</span>
      </header>
      <div className="tv-body">
        <section className="tv-panel">
          <p className="tv-label">지금 입장해 주세요</p>
          {calling.length ? (
            <div className="tv-nums">
              {calling.map((w) => (
                <span key={w.id} className={`tv-num num ${now - (w.calledAt ?? 0) < 60000 ? "fresh" : ""}`}>
                  {w.number}
                  <small>번</small>
                </span>
              ))}
            </div>
          ) : (
            <p className="tv-stat" style={{ fontSize: "clamp(28px,4vw,56px)" }}>호출 대기 중</p>
          )}
          {soon.length > 0 && (
            <p className="tv-foot" style={{ textAlign: "left", marginTop: 24 }}>
              곧 차례: {soon.map((w) => `${w.number}번`).join(" · ")}
            </p>
          )}
        </section>
        <section className="tv-panel">
          <p className="tv-label">기다리는 팀</p>
          <p className="tv-stat num">{order.length}팀</p>
          <p className="tv-foot" style={{ textAlign: "left", marginTop: 12 }}>
            지금 접수하면 약 {newWait}분(추정)
          </p>
          <p className="tv-foot" style={{ textAlign: "left", marginTop: 20 }}>
            {s.settings.accept === "OPEN" ? "입구 QR을 찍어 접수하세요" : s.settings.accept === "PAUSED" ? "잠시 접수를 멈췄어요" : "오늘 접수가 마감됐어요"}
          </p>
        </section>
      </div>
      <p className="tv-foot">호출 후 {s.settings.responseMinutes}분 안에 입구로 와 주세요 · 줄 서지 말고 휴대폰으로 기다리세요</p>
    </main>
  );
}
