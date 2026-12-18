"use client";
import { useMemo, useState } from "react";
import { CALLING, QUEUED, Status, Waiting, isValidPhone, queueOrder } from "@/lib/queue.ts";
import { addWaiting, useDemo, useNow } from "@/lib/demoStore.ts";
import { Icon, Loading, Sheet, toast } from "@/components/ui.tsx";
import { WaitingRow } from "@/components/WaitingRow.tsx";

const FILTERS: { key: string; label: string; match: Status[] }[] = [
  { key: "active", label: "진행 중", match: [...CALLING, ...QUEUED] },
  { key: "waiting", label: "대기", match: ["WAITING", "DEFERRED"] },
  { key: "soon", label: "곧 차례", match: ["NOTIFIED"] },
  { key: "calling", label: "호출 중", match: CALLING },
  { key: "entered", label: "입장", match: ["ENTERED"] },
  { key: "noshow", label: "미응답", match: ["NO_SHOW"] },
  { key: "cancel", label: "취소", match: ["CANCELLED"] },
  { key: "all", label: "전체", match: [] },
];

export default function QueuePage() {
  const s = useDemo();
  const now = useNow();
  const [f, setF] = useState("active");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    if (!s) return [];
    const order = queueOrder(s.waitings);
    const pos = new Map(order.map((w, i) => [w.id, i]));
    const filter = FILTERS.find((x) => x.key === f)!;
    const rank = (w: Waiting) => (CALLING.includes(w.status) ? 0 : QUEUED.includes(w.status) ? 1 : 2);
    return s.waitings
      .filter((w) => !filter.match.length || filter.match.includes(w.status))
      .filter((w) => !q || String(w.number) === q.trim() || (q.length >= 2 && w.phoneLast4.includes(q.trim())))
      .sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.sortKey - b.sortKey : rank(a) === 0 ? (a.calledAt ?? 0) - (b.calledAt ?? 0) : (b.endedAt ?? 0) - (a.endedAt ?? 0)))
      .map((w) => ({ w, ahead: pos.get(w.id) }));
  }, [s, f, q]);

  if (!s) return <Loading />;
  const count = (m: Status[]) => (m.length ? s.waitings.filter((w) => m.includes(w.status)).length : s.waitings.length);

  return (
    <>
      <div className="topbar">
        <h1>대기열</h1>
        <button className="btn primary sm" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          직원 등록
        </button>
      </div>
      <div className="seg" role="tablist" aria-label="상태 필터">
        {FILTERS.map((x) => (
          <button key={x.key} role="tab" aria-selected={f === x.key} className={f === x.key ? "on" : ""} onClick={() => setF(x.key)}>
            {x.label} {count(x.match)}
          </button>
        ))}
      </div>
      <div style={{ position: "relative", margin: "12px 0 16px" }}>
        <input
          className="input"
          inputMode="numeric"
          placeholder="대기번호 또는 연락처 뒤 4자리"
          value={q}
          onChange={(e) => setQ(e.target.value.replace(/\D/g, "").slice(0, 4))}
          aria-label="대기 검색"
          style={{ paddingLeft: 42 }}
        />
        <span style={{ position: "absolute", left: 14, top: 14, width: 20, height: 20, color: "var(--sub)" }}>
          <Icon name="search" />
        </span>
      </div>
      <section className="card">
        {rows.length ? (
          <div className="list">
            {rows.map(({ w, ahead }) => (
              <WaitingRow key={w.id} w={w} settings={s.settings} now={now} ahead={ahead} />
            ))}
          </div>
        ) : (
          <p className="sub">조건에 맞는 대기 건이 없어요.</p>
        )}
      </section>
      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [party, setParty] = useState(2);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    if (phone && !isValidPhone(phone)) return setErr("휴대폰 번호 형식을 확인해 주세요.");
    const r = addWaiting({ party, phone, note, source: "STAFF", notifyConsent: false });
    if (!r.ok) return setErr(r.reason === "DUPLICATE" ? `이미 ${r.waiting?.number}번으로 대기 중인 연락처예요.` : "등록할 수 없어요.");
    toast(`${r.waiting.number}번으로 등록했어요`);
    setPhone("");
    setNote("");
    setErr("");
    setParty(2);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="현장 손님 직접 등록">
      <div className="stack">
        <div className="field">
          <label>인원</label>
          <div className="stepper">
            <button className="icon-btn" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label="인원 줄이기">
              −
            </button>
            <b className="num">{party}명</b>
            <button className="icon-btn" onClick={() => setParty((p) => Math.min(20, p + 1))} aria-label="인원 늘리기">
              +
            </button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="ph">연락처(선택)</label>
          <input id="ph" className={`input ${err ? "error" : ""}`} inputMode="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <span className="sub small">직원 등록은 알림 동의를 받지 않아 문자 대신 직접 불러 주세요.</span>
        </div>
        <div className="field">
          <label htmlFor="nt">요청사항(선택)</label>
          <input id="nt" className="input" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {err && <p className="err">{err}</p>}
      </div>
      <div className="btns">
        <button className="btn" onClick={onClose}>
          닫기
        </button>
        <button className="btn primary" onClick={submit}>
          등록
        </button>
      </div>
    </Sheet>
  );
}
