"use client";
import { CALLING, DEFAULT_MEDIA, queueOrder, turnMinutes } from "@/lib/queue.ts";
import { useEffect, useRef, useState } from "react";
import { MediaStage } from "@/components/MediaStage.tsx";
import { heartbeat, isOpenNow, useDemo, useNow } from "@/lib/data.ts";
import { Logo, hm } from "@/components/ui.tsx";

export default function DisplayPage() {
  const s = useDemo();
  const now = useNow(10000);
  const storeId = s?.storeId;
  useEffect(() => {
    if (!storeId) return;
    const beat = () => heartbeat("TV", "매장 TV 화면", "TV 화면", storeId);
    beat();
    const t = setInterval(beat, 30000);
    return () => clearInterval(t);
  }, [storeId]);
  if (!s) return <div className="tv" />;
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (b.calledAt ?? 0) - (a.calledAt ?? 0));
  const order = queueOrder(s.waitings);
  const soon = order.slice(0, s.settings.notifyAhead);
  const newWait = (order.length + (calling.length ? 1 : 0)) * turnMinutes(s.waitings, s.settings).minutes;
  const media = { ...DEFAULT_MEDIA, ...s.settings.media };
  const tickerItems = order.map((w, i) => ({ id: w.id, text: `${w.number}번 ${w.party}명`, rank: i + 1 }));

  if (media.mode !== "NONE") {
    return (
      <main className="tv tv-media">
        <div className="tv-stage">
          <MediaStage media={media} />
          <div className="tv-corner">
            <b className="ellipsis">{s.settings.storeName}</b>
            <span className="num">{hm(now)}</span>
          </div>
          {media.popup && <CallPopup calling={calling.map((w) => ({ id: w.id, number: w.number, at: w.calledAt ?? 0 }))} />}
        </div>
        <div className="tv-bar">
          <div className={`tv-bar-call ${calling.some((w) => now - (w.calledAt ?? 0) < 60000) ? "fresh" : ""}`}>
            <span className="tv-bar-label">입장</span>
            <b className="num">{calling.length ? calling.slice(0, 3).map((w) => `${w.number}번`).join(" · ") : "—"}</b>
          </div>
          <div className="tv-bar-main">
            <span className="tv-bar-label">대기 {order.length}팀{order.length ? ` · 약 ${newWait}분` : ""}</span>
            <Ticker items={tickerItems} />
          </div>
        </div>
      </main>
    );
  }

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
            {s.settings.accept === "OPEN" && !isOpenNow(s.settings) ? `접수 시간 ${s.settings.openTime}~${s.settings.closeTime}` : s.settings.accept === "OPEN" ? "입구 QR을 찍어 접수하세요" : s.settings.accept === "PAUSED" ? "잠시 접수를 멈췄어요" : "오늘 접수가 마감됐어요"}
          </p>
        </section>
      </div>
      <Ticker items={tickerItems} />
      <p className="tv-foot">호출 후 {s.settings.responseMinutes}분 안에 입구로 와 주세요 · 줄 서지 말고 휴대폰으로 기다리세요</p>
    </main>
  );
}

/** 화면 아래로 흐르는 대기순 자막 */
function Ticker({ items }: { items: { id: string; text: string; rank: number }[] }) {
  if (!items.length) return <div className="ticker"><div className="ticker-track" style={{ paddingLeft: 24 }}>지금 기다리는 팀이 없어요</div></div>;
  const row = items.map((x) => (
    <span key={x.id}>
      <b>{x.rank}.</b>
      {x.text}
    </span>
  ));
  return (
    <div className="ticker" aria-label={`대기순: ${items.map((x) => x.text).join(", ")}`}>
      <div className="ticker-track move" style={{ ["--dur" as string]: `${Math.max(18, items.length * 4)}s` }} aria-hidden>
        <span style={{ display: "inline-flex", gap: 48, paddingLeft: 48 }}>{row}</span>
        <span style={{ display: "inline-flex", gap: 48, paddingLeft: 48 }}>{row}</span>
      </div>
    </div>
  );
}

/** 새로 호출된 번호를 영상 위에 몇 초 크게 띄움(처음 화면을 열 때 이미 호출 중인 번호는 띄우지 않음) */
function CallPopup({ calling }: { calling: { id: string; number: number; at: number }[] }) {
  const seen = useRef<Map<string, number> | null>(null);
  const [show, setShow] = useState<number[]>([]);
  const key = calling.map((c) => `${c.id}:${c.at}`).join(",");
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Map(calling.map((c) => [c.id, c.at]));
      return;
    }
    const fresh = calling.filter((c) => seen.current!.get(c.id) !== c.at && Date.now() - c.at < 60000);
    calling.forEach((c) => seen.current!.set(c.id, c.at));
    if (!fresh.length) return;
    setShow(fresh.map((c) => c.number));
    const t = setTimeout(() => setShow([]), 8000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!show.length) return null;
  return (
    <div className="tv-popup" role="alert">
      <div className="tv-popup-box">
        <p className="tv-label">지금 입장해 주세요</p>
        <p className="tv-num num">
          {show.join(" · ")}
          <small>번</small>
        </p>
      </div>
    </div>
  );
}
