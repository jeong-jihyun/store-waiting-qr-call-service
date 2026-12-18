"use client";
// 관리자 대시보드 — 전체 매장 실시간 모니터링(10초마다 갱신)
import { CALLING, QUEUED, Waiting, hourly, queueOrder, summarize, turnMinutes } from "@/lib/queue.ts";
import { DemoState, deviceOnline, isClosedToday, selectStore, useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, hm, mins } from "@/components/ui.tsx";

type Level = "red" | "orange";
interface Alert {
  level: Level;
  storeId: string;
  text: string;
  at: number;
}

function alertsOf(all: DemoState, now: number): Alert[] {
  const out: Alert[] = [];
  for (const st of all.stores) {
    const name = st.settings.storeName;
    const ws = all.waitings.filter((w) => w.storeId === st.id);
    for (const w of ws.filter((x) => CALLING.includes(x.status))) {
      const m = mins(w.calledAt!, now);
      if (m >= st.settings.responseMinutes) out.push({ level: "red", storeId: st.id, text: `${name} · ${w.number}번 호출 후 ${m}분 응답 없음`, at: w.calledAt! });
    }
    for (const d of all.devices.filter((x) => x.storeId === st.id && !deviceOnline(x, now)))
      out.push({ level: "orange", storeId: st.id, text: `${name} · ${d.name} 연결 끊김`, at: d.lastSeen });
    for (const e of all.errors.filter((x) => x.storeId === st.id && !x.resolved)) out.push({ level: "red", storeId: st.id, text: `${name} · ${e.message}`, at: e.at });
    const q = ws.filter((x) => QUEUED.includes(x.status)).length;
    if (st.settings.accept === "OPEN" && q >= st.settings.maxQueue * 0.8)
      out.push({ level: "orange", storeId: st.id, text: `${name} · 대기 ${q}/${st.settings.maxQueue}팀, 곧 가득 차요`, at: now });
  }
  return out.sort((a, b) => (a.level === b.level ? b.at - a.at : a.level === "red" ? -1 : 1));
}

function StoreCard({ all, id, now, on }: { all: DemoState; id: string; now: number; on: boolean }) {
  const st = all.stores.find((x) => x.id === id)!;
  const ws = all.waitings.filter((w) => w.storeId === id);
  const sum = summarize(ws);
  const calling = ws.filter((w) => CALLING.includes(w.status));
  const next = queueOrder(ws)[0];
  const longest = calling.reduce((m, w) => Math.max(m, mins(w.calledAt!, now)), 0);
  const over = calling.length > 0 && longest >= st.settings.responseMinutes;
  const devs = all.devices.filter((d) => d.storeId === id);
  const devOff = devs.filter((d) => !deviceOnline(d, now)).length;
  const errs = all.errors.filter((e) => e.storeId === id && !e.resolved).length;
  const est = (sum.queued + (sum.calling ? 1 : 0)) * turnMinutes(ws, st.settings).minutes;
  const holiday = isClosedToday(st.settings);
  const accept = holiday ? ["gray", "휴무"] : st.settings.accept === "OPEN" ? ["green", "접수 중"] : st.settings.accept === "PAUSED" ? ["orange", "일시중지"] : ["gray", "마감"];
  const fill = Math.min(100, Math.round((sum.queued / st.settings.maxQueue) * 100));
  return (
    <button className={`card store-card ${on ? "on" : ""}`} onClick={() => selectStore(id)} aria-pressed={on}>
      <div className="store-card-head">
        <b className="ellipsis">{st.settings.storeName}</b>
        <span className={`chip ${accept[0]}`}>{accept[1]}</span>
      </div>
      <div className="board-now">
        <div className={over ? "warn" : ""}>
          <span>지금 호출</span>
          <b className="num">{calling.length ? calling.map((w) => `${w.number}`).join("·") : "-"}</b>
          <em>{calling.length ? `${longest}분 지남${over ? " · 확인 필요" : ""}` : "호출 없음"}</em>
        </div>
        <div>
          <span>다음 차례</span>
          <b className="num">{next ? `${next.number}` : "-"}</b>
          <em>{next ? `${next.party}명 · ${mins(next.createdAt, now)}분째` : "대기 없음"}</em>
        </div>
      </div>
      <div className="store-card-nums num">
        <div><b>{sum.queued}</b><span>대기</span></div>
        <div><b>{sum.entered}</b><span>입장</span></div>
        <div><b>{sum.noShow}</b><span>미응답</span></div>
        <div><b>{est}분</b><span>예상 대기</span></div>
      </div>
      <div className="meter" aria-label={`대기 ${sum.queued}/${st.settings.maxQueue}팀`}>
        <i style={{ width: `${fill}%`, background: fill >= 80 ? "var(--orange)" : "var(--brand)" }} />
      </div>
      <div className="store-card-foot small">
        <span><span className={`dot ${devs.length && !devOff ? "on" : devOff ? "off" : ""}`} /> 기기 {devs.length - devOff}/{devs.length}</span>
        <span style={{ color: errs ? "var(--red)" : "var(--sub)" }}>오류 {errs}건</span>
        <span className="sub num">다음 {st.nextNumber}번</span>
      </div>
    </button>
  );
}

function HourlyChart({ ws }: { ws: Waiting[] }) {
  const rows = hourly(ws);
  if (!rows.length) return <p className="sub">아직 오늘 접수가 없어요.</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <div className="bars" role="img" aria-label={rows.map((r) => `${r.hour}시 ${r.count}팀`).join(", ")}>
      {rows.map((r) => (
        <div key={r.hour} className="bar">
          <span className="bar-val num">{r.count}</span>
          <i style={{ height: `${Math.max(6, (r.count / max) * 100)}%` }} />
          <span className="bar-label num">{r.hour}시</span>
        </div>
      ))}
    </div>
  );
}

export function DashboardPanel() {
  const s = useDemo();
  const now = useNow(10000);
  if (!s) return null;
  const { all } = s;
  const total = summarize(all.waitings);
  const finished = total.entered + total.noShow + total.cancelled;
  const noShowRate = finished ? Math.round((total.noShow / finished) * 100) : 0;
  const alerts = alertsOf(all, now);
  const devAll = all.devices.length;
  const devOn = all.devices.filter((d) => deviceOnline(d, now)).length;
  const current = queueOrder(s.waitings).slice(0, 5);

  return (
    <div className="stack">
      <p className="sub small live">
        <span className="dot on" /> 실시간 · {hm(now)} 기준 · 10초마다 갱신 · 매장 {all.stores.length}곳 합계
      </p>
      <div className="metrics six">
        <div className="metric"><b className="num">{total.total}팀</b><span>오늘 접수</span></div>
        <div className="metric blue"><b className="num">{total.queued}팀</b><span>지금 대기</span></div>
        <div className="metric red"><b className="num">{total.calling}팀</b><span>호출 중</span></div>
        <div className="metric green"><b className="num">{total.entered}팀</b><span>입장 완료</span></div>
        <div className="metric"><b className="num">{total.avgWait ?? "-"}{total.avgWait !== null ? "분" : ""}</b><span>평균 대기</span></div>
        <div className={`metric ${noShowRate >= 15 ? "red" : ""}`}><b className="num">{noShowRate}%</b><span>미응답률</span></div>
      </div>

      <h2 className="section-title" style={{ marginTop: 8 }}>매장 상황판 <span className="sub">· 눌러서 관리할 매장 선택</span></h2>
      <div className="store-grid">
        {all.stores.map((st) => (
          <StoreCard key={st.id} all={all} id={st.id} now={now} on={st.id === s.storeId} />
        ))}
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-title">
            <h2>경고</h2>
            <span className={`chip ${alerts.length ? "red" : "green"}`}>{alerts.length ? `${alerts.length}건` : "이상 없음"}</span>
          </div>
          {alerts.length ? (
            <div className="list">
              {alerts.slice(0, 8).map((a, i) => (
                <div key={i} className="row" onClick={() => selectStore(a.storeId)} style={{ cursor: "pointer" }}>
                  <span className={`dot ${a.level === "red" ? "off" : ""}`} style={a.level === "orange" ? { background: "var(--orange)" } : undefined} />
                  <div className="body small">{a.text}</div>
                  <span className="sub small num">{hm(a.at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="notice ok small"><Icon name="check" />모든 매장이 정상이에요.</p>
          )}
        </section>
        <section className="card">
          <div className="card-title">
            <h2>기기</h2>
            <span className="sub small num">정상 {devOn}/{devAll}</span>
          </div>
          <div className="list">
            {all.devices.slice().sort((a, b) => Number(deviceOnline(a, now)) - Number(deviceOnline(b, now))).slice(0, 6).map((d) => (
              <div key={d.id} className="row">
                <span className={`dot ${deviceOnline(d, now) ? "on" : "off"}`} />
                <div className="body small ellipsis">
                  {d.name} <span className="sub">· {all.stores.find((x) => x.id === d.storeId)?.settings.storeName}</span>
                </div>
                <span className="sub small num">{hm(d.lastSeen)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-title">
            <h2>시간대별 접수</h2>
            <span className="sub small ellipsis">{s.settings.storeName}</span>
          </div>
          <HourlyChart ws={s.waitings} />
        </section>
        <section className="card">
          <div className="card-title">
            <h2>다음 차례</h2>
            <span className="sub small ellipsis">{s.settings.storeName}</span>
          </div>
          {current.length ? (
            <div className="list">
              {current.map((w, i) => (
                <div key={w.id} className="row">
                  <span className="rank num">{i + 1}</span>
                  <div className="body small"><b>{w.number}번</b> · {w.party}명</div>
                  <span className="sub small num">{mins(w.createdAt, now)}분째</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="sub">기다리는 팀이 없어요.</p>
          )}
        </section>
      </div>
    </div>
  );
}
