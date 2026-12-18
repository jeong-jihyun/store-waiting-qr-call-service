"use client";
import { useState } from "react";
import { STATUS_LABEL, hourly, summarize } from "@/lib/queue.ts";
import { useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, Loading, StatusChip, hm, toast } from "@/components/ui.tsx";

export function RecordsPanel() {
  const s = useDemo();
  const [all, setAll] = useState(false);
  useNow(30000);
  if (!s) return <Loading />;
  const sum = summarize(s.waitings);
  const hours = hourly(s.waitings);
  const busiest = [...hours].sort((a, b) => b.count - a.count)[0];
  const list = [...s.waitings].sort((a, b) => b.number - a.number);

  const exportCsv = () => {
    const head = ["번호", "인원", "상태", "접수", "호출", "종료", "접수 경로", "연락처(마스킹)"];
    const rows = [...s.waitings]
      .sort((a, b) => a.number - b.number)
      .map((w) => [w.number, w.party, STATUS_LABEL[w.status], hm(w.createdAt), hm(w.calledAt), hm(w.endedAt), w.source === "QR" ? "QR" : "직원", w.phoneMasked]);
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `곧차례-오늘기록-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("CSV 파일을 내려받았어요");
  };

  return (
    <>
      <div className="grid-2">
        <div className="stack">
          <section className="card">
            <div className="card-title">
              <h2>상태별 집계</h2>
              <span className="sub small num">오늘 접수 {sum.total}팀 기준</span>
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
          <section className="card">
            <div className="card-title">
              <h2>시간대별 접수</h2>
            </div>
            <table className="table num">
              <thead>
                <tr><th>시간</th><th className="r">접수</th><th className="r">평균 대기</th></tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.hour}>
                    <td>{h.hour}~{h.hour + 1}시</td>
                    <td className="r">{h.count}팀</td>
                    <td className="r">{h.avgWait !== null ? `${h.avgWait}분` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {busiest && (
              <p className="notice ok small" style={{ marginTop: 12 }}>
                <Icon name="check" />
                {busiest.hour}~{busiest.hour + 1}시에 접수가 가장 많았어요({busiest.count}팀).
              </p>
            )}
          </section>
        </div>
        <section className="card">
          <div className="card-title">
            <h2>접수 내역</h2>
            <span className="sub small">{list.length}건 전체</span>
          </div>
          <div className="table-wrap">
            <table className="table num">
              <thead>
                <tr><th>번호</th><th>상태</th><th className="r">접수</th><th className="r">종료</th></tr>
              </thead>
              <tbody>
                {(all ? list : list.slice(0, 10)).map((w) => (
                  <tr key={w.id}>
                    <td>{w.number}번 · {w.party}명</td>
                    <td><StatusChip status={w.status} /></td>
                    <td className="r">{hm(w.createdAt)}</td>
                    <td className="r">{hm(w.endedAt)}</td>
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
      </div>
    </>
  );
}
