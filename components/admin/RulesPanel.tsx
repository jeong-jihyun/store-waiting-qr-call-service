"use client";
import { useEffect, useState } from "react";
import { StoreSettings } from "@/lib/queue.ts";
import { LIVE, resetDemo, resetNumbering, saveSettings, useDemo } from "@/lib/data.ts";
import { Loading, Sheet, attempt, toast } from "@/components/ui.tsx";

type NumKey = "maxQueue" | "notifyAhead" | "responseMinutes" | "deferLimit" | "deferSteps";
const NUMS: { key: NumKey; label: string; unit: string; min: number; max: number; help: string }[] = [
  { key: "maxQueue", label: "최대 대기", unit: "팀", min: 1, max: 200, help: "대기가 이만큼 차면 QR 접수를 잠시 막아요." },
  { key: "notifyAhead", label: "곧 차례 알림", unit: "팀 전", min: 1, max: 10, help: "앞에 남은 팀이 이 수 이하가 되면 손님에게 알려요." },
  { key: "responseMinutes", label: "호출 응답 제한", unit: "분", min: 1, max: 30, help: "지나도 자동 미응답 처리는 하지 않고 직원 화면에만 표시해요." },
  { key: "deferLimit", label: "미루기 횟수", unit: "회", min: 0, max: 3, help: "손님 한 명이 순서를 미룰 수 있는 횟수예요(0이면 사용 안 함)." },
  { key: "deferSteps", label: "미루기 이동", unit: "팀", min: 1, max: 5, help: "한 번 미룰 때 뒤로 이동하는 팀 수예요." },
];

export function RulesPanel() {
  const s = useDemo();
  const [form, setForm] = useState<StoreSettings | null>(null);
  const [reset, setReset] = useState(false);
  useEffect(() => {
    if (s && !form) setForm(s.settings);
  }, [s, form]);
  if (!s || !form) return <Loading />;

  const save = () => {
    if (!form.storeName.trim()) return toast("매장 이름을 입력해 주세요");
    if (form.closedDays.length === 7) return toast("7일 모두 휴무로는 저장할 수 없어요. 쉬는 요일만 눌러 주세요");
    if (!form.open24h && form.openTime >= form.closeTime) return toast("접수 종료 시각이 시작보다 늦어야 해요");
    // 이 칸에서 고치는 항목만 보낸다(접수 열기/중지·TV 영상은 다른 칸에서 바뀌므로 덮어쓰지 않음)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { accept, media, ...rules } = form;
    attempt(() => saveSettings({ ...rules, storeName: form.storeName.trim() }, s.storeId), "설정을 저장했어요");
  };
  const num = (k: NumKey, v: string, min: number, max: number) =>
    setForm({ ...form, [k]: Math.max(min, Math.min(max, Number(v.replace(/\D/g, "")) || min)) });

  return (
    <>
      <div className="grid-2">
        <section className="card stack">
          <div className="card-title" style={{ marginBottom: 0 }}>
            <h2>매장·운영시간</h2>
          </div>
          <div className="field">
            <label htmlFor="sn">매장 이름</label>
            <input id="sn" className="input" maxLength={30} value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} />
          </div>
          <label className="check" style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12, background: form.open24h ? "var(--brand-bg)" : undefined }}>
            <input type="checkbox" checked={!!form.open24h} onChange={(e) => setForm({ ...form, open24h: e.target.checked })} />
            <span>
              <b>24시간 영업</b>
              <br />
              <span className="sub small">언제든 QR 접수를 받아요. 대기번호는 자정에 초기화되지 않고, 아래 &apos;번호 다시 시작&apos;을 누를 때만 1번부터 시작해요.</span>
            </span>
          </label>
          {form.open24h ? (
            <button type="button" className="btn" style={{ whiteSpace: "normal" }} onClick={() => attempt(() => resetNumbering(s.storeId), "다음 손님은 1번이에요")}>
              번호 다시 시작 (지금 다음 {s.store.nextNumber}번)
            </button>
          ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div className="field">
              <label htmlFor="ot">접수 시작</label>
              <input id="ot" type="time" className="input" value={form.openTime} onChange={(e) => setForm({ ...form, openTime: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="ct">접수 종료</label>
              <input id="ct" type="time" className="input" value={form.closeTime} onChange={(e) => setForm({ ...form, closeTime: e.target.value })} />
            </div>
          </div>
          )}
          <div className="field">
            <label>쉬는 요일(정기 휴무)</label>
            <span className="sub small">쉬는 날만 눌러 주세요. 눌린 요일은 &apos;휴무&apos;로 표시돼요.</span>
            <div className="days">
              {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={form.closedDays.includes(i)}
                  className={form.closedDays.includes(i) ? "on" : ""}
                  onClick={() =>
                    setForm({ ...form, closedDays: form.closedDays.includes(i) ? form.closedDays.filter((x) => x !== i) : [...form.closedDays, i].sort() })
                  }
                >
                  {d}
                  <small>{form.closedDays.includes(i) ? "휴무" : "영업"}</small>
                </button>
              ))}
            </div>
            {form.closedDays.length === 7 ? (
              <span className="err">7일 모두 휴무예요. 이대로면 손님이 매일 QR 접수를 할 수 없어요.</span>
            ) : (
              <span className="sub small">
                {form.closedDays.length ? `${form.closedDays.map((i) => "일월화수목금토"[i]).join("·")}요일은 쉬어요. ` : "매일 영업해요. "}
                쉬는 날과 접수 시간 밖에는 손님 QR 접수를 자동으로 막아요(직원 현장 등록은 가능).
              </span>
            )}
          </div>
        </section>
        <section className="card stack">
          <div className="card-title" style={{ marginBottom: 0 }}>
            <h2>대기 규칙</h2>
          </div>
          {NUMS.map((n) => (
            <div className="field" key={n.key}>
              <label htmlFor={n.key}>{n.label}</label>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input id={n.key} className="input num" inputMode="numeric" style={{ maxWidth: 120 }} value={form[n.key]} onChange={(e) => num(n.key, e.target.value, n.min, n.max)} />
                <span className="sub">{n.unit}</span>
              </div>
              <span className="sub small">{n.help}</span>
            </div>
          ))}
          <button className="btn primary block" onClick={save}>
            설정 저장
          </button>
        </section>
        {!LIVE && (
        <section className="card">
          <div className="card-title">
            <h2>체험 데이터</h2>
          </div>
          <p className="sub small">지금 보이는 대기·기록은 모두 예시예요. 처음 상태로 되돌릴 수 있어요.</p>
          <button className="btn danger block" style={{ marginTop: 12 }} onClick={() => setReset(true)}>
            예시 데이터 처음으로
          </button>
        </section>
        )}
      </div>
      <Sheet open={reset} onClose={() => setReset(false)} title="예시 데이터를 처음으로 되돌릴까요?">
        <p className="sub">이 브라우저에서 바꾼 대기·설정이 모두 지워지고 예시 상태로 돌아가요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setReset(false)}>
            돌아가기
          </button>
          <button
            className="btn primary"
            onClick={() => {
              resetDemo();
              setForm(null);
              setReset(false);
              toast("예시 데이터로 되돌렸어요");
            }}
          >
            되돌리기
          </button>
        </div>
      </Sheet>
    </>
  );
}
