"use client";
import Link from "next/link";
import { CALLING, queueOrder, summarize, turnMinutes } from "@/lib/queue.ts";
import { useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, Loading, Logo, hm } from "@/components/ui.tsx";
import { WaitingRow } from "@/components/WaitingRow.tsx";

const ACCEPT_LABEL = { OPEN: "접수 중", PAUSED: "접수 일시중지", CLOSED: "접수 마감" } as const;

export default function Home() {
  const s = useDemo();
  const now = useNow();
  if (!s) return <Loading />;
  const sum = summarize(s.waitings);
  const order = queueOrder(s.waitings);
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (a.calledAt ?? 0) - (b.calledAt ?? 0));
  const t = turnMinutes(s.waitings, s.settings);
  const recent = [...s.waitings].filter((w) => w.endedAt).sort((a, b) => b.endedAt! - a.endedAt!).slice(0, 5);

  return (
    <>
      <div className="topbar">
        <Logo />
        <h1 className="ellipsis">{s.settings.storeName}</h1>
        <span className={`chip ${s.settings.accept === "OPEN" ? "green" : "orange"}`}>{ACCEPT_LABEL[s.settings.accept]}</span>
      </div>
      <p className="demo-bar">체험용 예시 데이터예요. 실제 손님 정보가 아니며 이 브라우저에만 저장돼요.</p>

      <div className="metrics">
        <div className="metric blue">
          <b className="num">{sum.queued}팀</b>
          <span>현재 대기</span>
        </div>
        <div className="metric red">
          <b className="num">{sum.calling}팀</b>
          <span>호출 중</span>
        </div>
        <div className="metric green">
          <b className="num">{sum.entered}팀</b>
          <span>오늘 입장</span>
        </div>
        <div className="metric">
          <b className="num">{sum.total}팀</b>
          <span>오늘 접수</span>
        </div>
      </div>
      <p className="sub small" style={{ margin: "8px 2px 16px" }}>
        새로 오는 손님 예상 대기 약 {(sum.queued + (sum.calling ? 1 : 0)) * t.minutes}분 · 팀당 {t.minutes}분({t.basis}) · {hm(now)} 기준 추정값
      </p>

      <div className="grid-2">
        <div className="stack">
          <section className="card">
            <div className="card-title">
              <h2>호출 중</h2>
              <span className="sub small">응답 제한 {s.settings.responseMinutes}분</span>
            </div>
            {calling.length ? (
              <div className="list">
                {calling.map((w) => (
                  <WaitingRow key={w.id} w={w} settings={s.settings} now={now} />
                ))}
              </div>
            ) : (
              <p className="sub">호출 중인 손님이 없어요.</p>
            )}
          </section>
          <section className="card">
            <div className="card-title">
              <h2>다음 차례</h2>
              <Link href="/queue" className="btn sm ghost">
                전체 {order.length}팀 보기
              </Link>
            </div>
            {order.length ? (
              <div className="list">
                {order.slice(0, 3).map((w, i) => (
                  <WaitingRow key={w.id} w={w} settings={s.settings} now={now} ahead={i} />
                ))}
              </div>
            ) : (
              <p className="sub">기다리는 손님이 없어요.</p>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="card">
            <div className="card-title">
              <h2>바로 가기</h2>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <Link href="/queue" className="btn primary block">
                <Icon name="queue" />
                대기 목록
              </Link>
              <Link href="/guest" target="_blank" className="btn block">
                <Icon name="phone" />
                손님 접수 화면 미리보기
              </Link>
              <Link href="/qr" className="btn block">
                <Icon name="qr" />
                접수 열기·중지
              </Link>
            </div>
          </section>
          <section className="card">
            <div className="card-title">
              <h2>최근 처리</h2>
              <Link href="/records" className="btn sm ghost">
                기록
              </Link>
            </div>
            <div className="list">
              {recent.map((w) => (
                <WaitingRow key={w.id} w={w} settings={s.settings} now={now} />
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
