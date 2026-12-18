"use client";
import { AcceptMode, QUEUED } from "@/lib/queue.ts";
import { saveSettings, useDemo } from "@/lib/demoStore.ts";
import { Icon, Loading, toast } from "@/components/ui.tsx";

const MODES: { key: AcceptMode; label: string; desc: string }[] = [
  { key: "OPEN", label: "접수 열기", desc: "손님이 QR로 새 대기를 접수할 수 있어요." },
  { key: "PAUSED", label: "일시중지", desc: "새 접수만 잠시 막아요. 기존 대기는 그대로 처리해요." },
  { key: "CLOSED", label: "오늘 마감", desc: "오늘 신규 접수를 받지 않아요. 남은 대기는 직원이 처리해요." },
];

export function AcceptPanel() {
  const s = useDemo();
  if (!s) return <Loading />;
  const queued = s.waitings.filter((w) => QUEUED.includes(w.status)).length;
  return (
    <>
      <div>
        <section className="card">
          <div className="card-title">
            <h2>신규 접수</h2>
            <span className="sub small num">
              대기 {queued} / 최대 {s.settings.maxQueue}팀
            </span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {MODES.map((m) => (
              <label key={m.key} className="check" style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12, background: s.settings.accept === m.key ? "var(--green-bg)" : undefined }}>
                <input
                  type="radio"
                  name="accept"
                  checked={s.settings.accept === m.key}
                  onChange={() => {
                    saveSettings({ accept: m.key });
                    toast(`${m.label}로 바꿨어요`);
                  }}
                />
                <span>
                  <b>{m.label}</b>
                  <br />
                  <span className="sub small">{m.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
