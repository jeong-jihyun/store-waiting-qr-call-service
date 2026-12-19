"use client";
// 기록: 오늘(실시간) · 날짜 골라 보기 · 최근 7일/30일 추이 · 직원 작업 기록(감사)
import { useEffect, useMemo, useState } from "react";
import { STATUS_LABEL, Waiting, hourly, summarize } from "@/lib/queue.ts";
import { AuditRow, LIVE, RecordRow, fetchRecords, useDemo, useNow } from "@/lib/data.ts";
import { Icon, Loading, StatusChip, hm, toast } from "@/components/ui.tsx";

type Mode = "today" | "day" | "7" | "30";
const kst = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export function RecordsPanel() {
  const s = useDemo();
  useNow(30000);
  const [mode, setMode] = useState<Mode>("today");
  const today = kst(Date.now());
  const [day, setDay] = useState(today);
  const [data, setData] = useState<{ rows: RecordRow[]; audit: AuditRow[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [all, setAll] = useState(false);

  const range = useMemo(() => {
    if (mode === "today") return { from: today, to: today };
    if (mode === "day") return { from: day, to: day };
    const n = Number(mode);
    return { from: kst(Date.now() - (n - 1) * 86400000), to: today };
  }, [mode, day, today]);

  const storeId = s?.storeId;
  useEffect(() => {
    if (!LIVE || !storeId) return;
    let off = false;
    setLoading(true);
    fetchRecords(storeId, range.from, range.to, true)
      .then((r) => !off && setData(r))
      .catch((e: Error) => !off && toast(e.message))
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
  }, [storeId, range.from, range.to, mode === "today" ? s?.waitings.length : 0]);

  if (!s) return <Loading />;
  // 오늘은 실시간 데이터, 다른 기간은 서버에서 받은 요약
  const rows = (mode === "today" ? s.waitings : data?.rows ?? []) as unknown as Waiting[];
  const sum = summarize(rows);
  const hours = hourly(rows);
  const busiest = [...hours].sort((a, b) => b.count - a.count)[0];
  const list = [...rows].sort((a, b) => b.createdAt - a.createdAt);
  const multi = mode === "7" || mode === "30";

  const byDay = multi
    ? Array.from({ length: Number(mode) }, (_, i) => {
        const d = kst(Date.now() - (Number(mode) - 1 - i) * 86400000);
        const r = (data?.rows ?? []).filter((x) => x.day === d);
        return { d, total: r.length, entered: r.filter((x) => x.status === "ENTERED").length };
      })
    : [];
  const maxDay = Math.max(1, ...byDay.map((x) => x.total));
  const byWeek = multi
    ? WEEK.map((w, i) => {
        const days = byDay.filter((x) => new Date(x.d + "T00:00:00Z").getUTCDay() === i);
        const tot = days.reduce((a, b) => a + b.total, 0);
        return { w, avg: days.length ? Math.round((tot / days.length) * 10) / 10 : 0 };
      })
    : [];

  const exportCsv = () => {
    const head = ["날짜", "번호", "인원", "상태", "접수", "호출", "종료", "접수 경로", "연락처(마스킹)"];
    const out = [...rows]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((w) => [kst(w.createdAt), w.number, w.party, STATUS_LABEL[w.status], hm(w.createdAt), hm(w.calledAt ?? undefined), hm(w.endedAt ?? undefined), w.source === "QR" ? "QR" : "직원", w.phoneMasked]);
    const csv = "\uFEFF" + [head, ...out].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `곧차례-기록-${range.from}${range.to !== range.from ? `_${range.to}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("CSV 파일을 내려받았어요");
  };

  return (
    <div className="stack">
      <div className="scan-bar">
        <div className="seg" role="tablist" aria-label="기간">
          {(
            [
              ["today", "오늘"],
              ["day", "날짜 선택"],
              ["7", "최근 7일"],
              ["30", "최근 30일"],
            ] as [Mode, string][]
          ).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? "on" : ""} onClick={() => (LIVE || k === "today" ? setMode(k) : toast("체험판은 오늘 기록만 볼 수 있어요"))}>
              {l}
            </button>
          ))}
        </div>
        {mode === "day" && <input type="date" className="input" style={{ maxWidth: 180 }} max={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="날짜" />}
        <button className="btn sm" onClick={exportCsv} disabled={!rows.length}>
          <Icon name="download" />
          CSV
        </button>
      </div>
      {loading && mode !== "today" && <p className="sub small">불러오는 중…</p>}

      <div className="grid-2">
        <div className="stack">
          <section className="card">
            <div className="card-title">
              <h2>상태별 집계</h2>
              <span className="sub small num">{range.from === range.to ? range.from : `${range.from} ~ ${range.to}`} · 접수 {sum.total}팀</span>
            </div>
            <table className="table num">
              <tbody>
                <tr><td>입장 완료</td><td className="r"><b>{sum.entered}팀</b></td><td className="r sub">{sum.avgWait !== null ? `평균 대기 ${sum.avgWait}분` : "-"}</td></tr>
                <tr><td>취소</td><td className="r"><b>{sum.cancelled}팀</b></td><td className="r sub">손님·직원 취소</td></tr>
                <tr><td>미응답</td><td className="r"><b>{sum.noShow}팀</b></td><td className="r sub">직원 확인 후 확정</td></tr>
                <tr><td>진행 중</td><td className="r"><b>{sum.queued + sum.calling}팀</b></td><td className="r sub">대기 {sum.queued} · 호출 {sum.calling}</td></tr>
                <tr><td><b>합계</b></td><td className="r"><b>{sum.total}팀</b></td><td /></tr>
              </tbody>
            </table>
          </section>

          {multi && (
            <section className="card">
              <div className="card-title">
                <h2>날짜별 접수</h2>
                <span className="sub small">진한 막대 = 입장</span>
              </div>
              <div className="bars days-bars" role="img" aria-label={byDay.map((x) => `${x.d} ${x.total}팀`).join(", ")}>
                {byDay.map((x) => (
                  <div key={x.d} className="bar" title={`${x.d} 접수 ${x.total} · 입장 ${x.entered}`}>
                    {mode === "7" && <span className="bar-val num">{x.total}</span>}
                    <i className="bar-total" style={{ height: `${Math.max(3, (x.total / maxDay) * 100)}%` }}>
                      <i style={{ height: x.total ? `${(x.entered / x.total) * 100}%` : 0 }} />
                    </i>
                    <span className="bar-label num">{mode === "7" ? WEEK[new Date(x.d + "T00:00:00Z").getUTCDay()] : x.d.slice(8)}</span>
                  </div>
                ))}
              </div>
              <table className="table num" style={{ marginTop: 12 }}>
                <thead><tr>{byWeek.map((x) => <th key={x.w} className="r">{x.w}</th>)}</tr></thead>
                <tbody><tr>{byWeek.map((x) => <td key={x.w} className="r">{x.avg}</td>)}</tr></tbody>
              </table>
              <p className="sub small">요일별 하루 평균 접수(팀)</p>
            </section>
          )}

          <section className="card">
            <div className="card-title">
              <h2>시간대별 접수</h2>
            </div>
            {hours.length ? (
              <table className="table num">
                <thead><tr><th>시간</th><th className="r">접수</th><th className="r">평균 대기</th></tr></thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h.hour}><td>{h.hour}~{h.hour + 1}시</td><td className="r">{h.count}팀</td><td className="r">{h.avgWait !== null ? `${h.avgWait}분` : "-"}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="sub">이 기간에는 접수가 없어요.</p>
            )}
            {busiest && (
              <p className="notice ok small" style={{ marginTop: 12 }}>
                <Icon name="check" />
                {busiest.hour}~{busiest.hour + 1}시에 접수가 가장 많았어요({busiest.count}팀).
              </p>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="card-title">
              <h2>접수 내역</h2>
              <span className="sub small">{list.length}건</span>
            </div>
            <div className="table-wrap">
              <table className="table num">
                <thead><tr><th>번호</th><th>상태</th><th className="r">접수</th><th className="r">종료</th></tr></thead>
                <tbody>
                  {(all ? list : list.slice(0, 10)).map((w) => (
                    <tr key={w.id}>
                      <td>{multi ? `${kst(w.createdAt).slice(5)} ` : ""}{w.number}번 · {w.party}명</td>
                      <td><StatusChip status={w.status} /></td>
                      <td className="r">{hm(w.createdAt)}</td>
                      <td className="r">{hm(w.endedAt ?? undefined)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.length > 10 && (
              <button className="btn ghost block" onClick={() => setAll(!all)}>
                {all ? "접기" : `전체 ${list.length}건 보기`}
              </button>
            )}
          </section>

          <section className="card">
            <div className="card-title">
              <h2>직원 작업 기록</h2>
              <span className="sub small">설정·직원·순서 조정·비상 조치</span>
            </div>
            {!LIVE ? (
              <p className="sub small">체험판에서는 작업 기록이 남지 않아요.</p>
            ) : data?.audit.length ? (
              <div className="list">
                {data.audit.slice(0, 50).map((a, i) => (
                  <div key={i} className="row">
                    <div className="body">
                      <div className="small"><b>{a.action}</b>{a.detail ? ` · ${a.detail}` : ""}</div>
                      <div className="sub small num">{kst(a.at).slice(5)} {hm(a.at)} · {a.name}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="sub small">이 기간에는 작업 기록이 없어요.</p>
            )}
          </section>
        </div>
      </div>
      <p className="sub small">연락처는 대기가 끝나고 30일이 지나면 매일 새벽 자동으로 지워져요(번호·인원·시각 통계는 남아요).</p>
    </div>
  );
}
