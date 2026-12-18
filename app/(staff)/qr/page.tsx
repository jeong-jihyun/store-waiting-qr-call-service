"use client";
import Link from "next/link";
import { AcceptMode, QUEUED } from "@/lib/queue.ts";
import { saveSettings, useDemo } from "@/lib/demoStore.ts";
import { Icon, Loading, toast } from "@/components/ui.tsx";

const MODES: { key: AcceptMode; label: string; desc: string }[] = [
  { key: "OPEN", label: "접수 열기", desc: "손님이 QR로 새 대기를 접수할 수 있어요." },
  { key: "PAUSED", label: "일시중지", desc: "새 접수만 잠시 막아요. 기존 대기는 그대로 처리해요." },
  { key: "CLOSED", label: "오늘 마감", desc: "오늘 신규 접수를 받지 않아요. 남은 대기는 직원이 처리해요." },
];

export default function QrPage() {
  const s = useDemo();
  if (!s) return <Loading />;
  const queued = s.waitings.filter((w) => QUEUED.includes(w.status)).length;
  return (
    <>
      <div className="topbar">
        <h1>QR·안내</h1>
      </div>
      <div className="grid-2">
        <section className="card">
          <div className="card-title">
            <h2>입구용 QR</h2>
            <span className="chip outline">6단계에서 발급</span>
          </div>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <div className="qr-box">
              QR 자리표시
              <br />
              (실제 QR 아님)
            </div>
            <div className="stack" style={{ flex: 1, minWidth: 180, gap: 8 }}>
              <p className="small sub">실제 서비스에서는 추측할 수 없는 서명 토큰으로 QR을 만들고, 유출되면 폐기·재발급할 수 있어요.</p>
              <Link href="/guest" target="_blank" className="btn primary">
                <Icon name="phone" />
                손님 화면 미리보기
              </Link>
            </div>
          </div>
        </section>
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
        <section className="card">
          <div className="card-title">
            <h2>손님 안내 문구</h2>
          </div>
          <dl className="kv">
            <dt>접수 시간</dt>
            <dd className="num">
              {s.settings.openTime}~{s.settings.closeTime}
            </dd>
            <dt>곧 차례</dt>
            <dd>앞 {s.settings.notifyAhead}팀 남으면 알림</dd>
            <dt>호출 후</dt>
            <dd>{s.settings.responseMinutes}분 안에 와 주세요</dd>
            <dt>미루기</dt>
            <dd>
              {s.settings.deferLimit}회 · 뒤로 {s.settings.deferSteps}팀
            </dd>
          </dl>
          <p className="notice info small" style={{ marginTop: 14 }}>
            <Icon name="info" />
            호출 후 시간이 지나도 자동으로 미응답 처리하지 않아요. 직원이 확인한 뒤 확정해요.
          </p>
          <Link href="/settings" className="btn block" style={{ marginTop: 12 }}>
            대기 규칙 바꾸기
          </Link>
        </section>
      </div>
    </>
  );
}
