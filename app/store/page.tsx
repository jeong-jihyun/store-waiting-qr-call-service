"use client";
import { useEffect, useRef, useState } from "react";
import { CALLING, FINISHED, STATUS_LABEL, Waiting, aheadCount, isValidPhone, parseTicket, queueOrder } from "@/lib/queue.ts";
import { addWaiting, callWaiting, enterByScan, rejoinWaiting, findByTicket, heartbeat, logError, useDemo, useNow } from "@/lib/data.ts";
import { SOURCE_LABEL, ScanSource, useScanner } from "@/lib/scanner.ts";
import { CameraScanner } from "@/components/CameraScanner.tsx";
import { armAudio, chime } from "@/lib/alerts.ts";
import { Icon, Loading, ScreenHead, Sheet, attempt, hm, mins, toast } from "@/components/ui.tsx";
import { WaitingActions, WaitingRow } from "@/components/WaitingRow.tsx";
import { StatusChip } from "@/components/ui.tsx";
import { smsHref } from "@/lib/sms.ts";
import { TvGuide } from "@/components/TvGuide.tsx";
import { AutoSms } from "@/components/AutoSms.tsx";
import { ScannerStatus } from "@/components/ScannerStatus.tsx";
import { inApp } from "@/lib/appBridge.ts";

export default function StorePage() {
  const s = useDemo();
  const now = useNow(10000);
  const [tab, setTab] = useState<"call" | "tv">("call");
  const [adding, setAdding] = useState(false);
  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [pick, setPick] = useState<Waiting[] | null>(null);
  const [lastScan, setLastScan] = useState<{ at: number; source: ScanSource } | null>(null);
  useEffect(() => {
    if (result?.kind !== "ok") return;
    const t = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(t);
  }, [result]);

  // 새 손님이 접수되면 짧은 소리 + 안내(첫 화면 터치 후부터 소리 재생 가능)
  useEffect(armAudio, []);
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!s) return;
    const ids = new Set(s.waitings.map((w) => w.id));
    if (known.current) {
      const fresh = s.waitings.filter((w) => !known.current!.has(w.id) && Date.now() - w.createdAt < 60000 && !FINISHED.includes(w.status));
      if (fresh.length) {
        chime(false);
        toast(`새 손님 ${fresh.map((w) => `${w.number}번`).join(", ")} 접수`);
      }
    }
    known.current = ids;
  }, [s]);

  // 이 화면이 켜져 있음을 관리자 '기기 상태'에 알림(30초마다)
  const storeId = s?.storeId;
  useEffect(() => {
    if (!storeId) return;
    const beat = () => heartbeat("STORE", "매장 호출 화면", inApp() ? "매장 앱" : "웹 브라우저", storeId);
    beat();
    const t = setInterval(beat, 30000);
    return () => clearInterval(t);
  }, [storeId]);

  const handleScan = (raw: string, source: ScanSource, detail?: string) => {
    if (!s) return;
    setCamera(false);
    setLastScan({ at: Date.now(), source });
    if (source === "APP" || source === "HID") heartbeat("SCANNER", "핸드 스캐너", detail || SOURCE_LABEL[source], s.storeId);
    // 대기번호 직접 입력(숫자 1~4자리)
    if (source === "MANUAL" && /^\d{1,4}$/.test(raw)) {
      // 대기번호 또는 전화 뒷자리 4자리로 찾기(진행 중인 대기 우선)
      const active = s.waitings.filter((x) => !FINISHED.includes(x.status));
      const hits = active.filter((x) => x.number === Number(raw) || (raw.length === 4 && x.phoneLast4 === raw));
      if (hits.length === 1) return decide(hits[0], source);
      if (hits.length > 1) return setPick(hits);
      const done = s.waitings.filter((x) => x.number === Number(raw)).sort((a, b) => b.createdAt - a.createdAt)[0];
      return done ? decide(done, source) : setResult({ kind: "error", title: `${raw}에 맞는 대기가 없어요`, desc: "대기번호나 전화번호 뒤 4자리를 다시 확인해 주세요." });
    }
    const token = parseTicket(raw);
    if (!token) {
      logError("SCAN", `대기표 형식이 아닌 코드를 읽었어요(${SOURCE_LABEL[source]}).`, s.storeId);
      return setResult({ kind: "error", title: "곧차례 대기표가 아니에요", desc: "손님 휴대폰의 대기표 QR을 다시 찍어 주세요." });
    }
    const w = findByTicket(token);
    if (!w) {
      logError("SCAN", `등록되지 않은 대기표를 읽었어요(${SOURCE_LABEL[source]}).`, s.storeId);
      return setResult({ kind: "error", title: "등록되지 않은 대기표예요", desc: "지난 날짜 대기표이거나 잘못된 QR일 수 있어요." });
    }
    if (w.storeId !== s.storeId) {
      logError("SCAN", `다른 매장 대기표(${w.number}번)를 읽었어요.`, s.storeId);
      return setResult({ kind: "error", title: "다른 매장 대기표예요", desc: `${w.number}번 · 이 매장 대기가 아니에요.` });
    }
    decide(w, source);
  };
  const decide = (w: Waiting, source: ScanSource) => {
    if (FINISHED.includes(w.status)) return setResult({ kind: "error", title: `${w.number}번은 이미 ${STATUS_LABEL[w.status]} 처리됐어요`, w });
    if (CALLING.includes(w.status)) {
      enterByScan(w.id, SOURCE_LABEL[source])
        .then(() => setResult({ kind: "ok", title: `${w.number}번 입장 완료`, desc: `${w.party}명 · ${SOURCE_LABEL[source]}`, w }))
        .catch((e: Error) => setResult({ kind: "error", title: e.message || "처리하지 못했어요", w }));
      return;
    }
    setResult({ kind: "confirm", title: `${w.number}번은 아직 호출 전이에요`, desc: `앞에 ${aheadCount(s!.waitings, w.id)}팀이 있어요. 그래도 입장 처리할까요?`, w, source });
  };
  useScanner(handleScan, !adding && !camera && tab === "call");

  if (!s) return <Loading />;
  const order = queueOrder(s.waitings);
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (a.calledAt ?? 0) - (b.calledAt ?? 0));
  const next = order[0];
  // 최근 처리 6건 + 오늘 미응답 손님(늦게 오면 다시 넣기)
  const done = s.waitings.filter((w) => FINISHED.includes(w.status) && w.endedAt).sort((a, b) => b.endedAt! - a.endedAt!);
  const recent = [...new Set([...done.slice(0, 6), ...done.filter((w) => w.status === "NO_SHOW")])];

  const tabs = (
    <nav className="tabs" role="tablist" aria-label="매장 화면 메뉴">
      <button role="tab" aria-selected={tab === "call"} className={tab === "call" ? "on" : ""} onClick={() => setTab("call")}>
        호출
      </button>
      <button role="tab" aria-selected={tab === "tv"} className={tab === "tv" ? "on" : ""} onClick={() => setTab("tv")}>
        TV 가이드
      </button>
    </nav>
  );
  if (tab === "tv")
    return (
      <main className="page">
        <ScreenHead title="매장 호출" sub={`${s.settings.storeName} · 대기 ${order.length}팀`} />
        {tabs}
        <TvGuide />
      </main>
    );

  return (
    <main className="page">
      <ScreenHead
        title="매장 호출"
        sub={`${s.settings.storeName} · 대기 ${order.length}팀`}
      />
      {tabs}
      {s.all.errors.some((e) => e.storeId === s.storeId && !e.resolved) && (
        <a href="/admin" className="notice small" style={{ marginBottom: 12, background: "var(--red-bg)", color: "var(--red)" }}>
          <Icon name="alert" />
          확인하지 않은 오류가 {s.all.errors.filter((e) => e.storeId === s.storeId && !e.resolved).length}건 있어요 · 관리자 화면 장애 대응에서 확인
        </a>
      )}
      {s.settings.accept !== "OPEN" && (
        <p className="notice small" style={{ marginBottom: 16 }}>
          <Icon name="info" />
          지금 QR 신규 접수가 {s.settings.accept === "PAUSED" ? "일시중지" : "마감"} 상태예요(관리자 화면에서 변경).
        </p>
      )}

      <section className="card" style={{ marginBottom: "var(--gap)" }}>
        <div className="scan-bar">
          <ScannerStatus
            storeId={s.storeId}
            lastScan={lastScan}
            now={now}
            seen={s.all.devices
              .filter((d) => d.storeId === s.storeId && d.kind === "SCANNER")
              .sort((x, y) => y.lastSeen - x.lastSeen)
              .map((d) => ({ name: d.detail || d.name, lastSeen: d.lastSeen }))[0]}
          />
          <input
            className="input"
            data-scan-target="true"
            placeholder="대기번호 · 전화 뒤 4자리 · QR 내용"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && manual.trim()) {
                handleScan(manual.trim(), "MANUAL");
                setManual("");
              }
            }}
            aria-label="대기번호, 전화 뒤 4자리 또는 QR 직접 입력"
          />
        </div>
        <div className="big-actions">
          <button className="btn big-btn" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            현장 등록
          </button>
          <button className="btn big-btn primary" onClick={() => setCamera(true)}>
            <Icon name="qr" />
            QR 읽기
          </button>
        </div>
      </section>

      <div className="stack">
        {calling.map((w) => {
          const el = mins(w.calledAt!, now);
          const over = el >= s.settings.responseMinutes;
          return (
            <section key={w.id} className="card now-calling">
              <span className="chip red">{w.status === "RECALLED" ? "재호출 중" : "호출 중"}</span>
              <div className="big num" style={{ marginTop: 8 }}>{w.number}번</div>
              <p className="sub">
                {w.party}명 · {hm(w.calledAt)} 호출 · {el}분 지남
              </p>
              {over && (
                <p className="small" style={{ color: "var(--red)", marginTop: 4 }}>
                  응답 제한 {s.settings.responseMinutes}분이 지났어요. 손님이 있는지 확인해 주세요.
                </p>
              )}
              <WaitingActions w={w} settings={s.settings} now={now} big />
              {smsHref(w, s.settings) && (
                <a className="btn block" style={{ marginTop: 8 }} href={smsHref(w, s.settings)!}>
                  {w.number}번에게 문자 보내기
                </a>
              )}
            </section>
          );
        })}

        <button
          className="btn primary block next-btn"
          disabled={!next}
          onClick={() => {
            if (!next) return;
            attempt(() => callWaiting(next.id), `${next.number}번을 호출했어요`);
          }}
        >
          {next ? `다음 손님 호출 · ${next.number}번 ${next.party}명` : "기다리는 손님이 없어요"}
        </button>

        <AutoSms storeId={s.storeId} waitings={s.waitings} settings={s.settings} />

        <section className="card" style={{ order: 9 }}>
          <div className="card-title">
            <h2>최근 처리</h2>
            <span className="sub small">눌러서 되돌리기 · 미응답 다시 넣기</span>
          </div>
          {recent.length ? (
            <div className="list">
              {recent.map((w) => (
                <WaitingRow key={w.id} w={w} settings={s.settings} now={now} compact />
              ))}
            </div>
          ) : (
            <p className="sub">아직 처리한 손님이 없어요.</p>
          )}
        </section>
        <section className="card">
          <div className="card-title">
            <h2>기다리는 손님</h2>
            <span className="sub small num">{order.length}팀</span>
          </div>
          {order.length ? (
            <div className="list">
              {order.map((w, i) => (
                <WaitingRow key={w.id} w={w} settings={s.settings} now={now} ahead={i} compact />
              ))}
            </div>
          ) : (
            <p className="sub">기다리는 손님이 없어요.</p>
          )}
        </section>
      </div>
      <AddSheet open={adding} onClose={() => setAdding(false)} storeId={s.storeId} onDone={(num, entered) => setResult({ kind: "ok", num, title: entered ? `${num}번 바로 입장 처리했어요` : `${num}번으로 등록했어요`, desc: entered ? "대기 없이 입장한 손님으로 기록돼요." : "휴대폰이 없는 손님에게는 이 번호를 말로 알려 주세요. 호출할 때 번호로 불러 주세요." })} />
      <Sheet open={!!pick} onClose={() => setPick(null)} title="어느 손님인가요?">
        <div className="list">
          {pick?.map((w) => (
            <button key={w.id} className="row pick-row" onClick={() => { setPick(null); decide(w, "MANUAL"); }}>
              <StatusChip status={w.status} />
              <span className="body title num">{w.number}번 · {w.party}명</span>
              <span className="sub small num">{w.phoneMasked}</span>
            </button>
          ))}
        </div>
        <div className="btns">
          <button className="btn" onClick={() => setPick(null)}>닫기</button>
        </div>
      </Sheet>
      <Sheet open={camera} onClose={() => setCamera(false)} title="카메라로 대기표 읽기">
        {camera && (
          <CameraScanner
            onScan={(t) => handleScan(t, "CAMERA")}
            onError={(m) => logError("DEVICE", m, s.storeId)}
          />
        )}
        <div className="btns">
          <button className="btn" onClick={() => setCamera(false)}>닫기</button>
        </div>
      </Sheet>
      <Sheet open={!!result} onClose={() => setResult(null)} title={result?.kind === "ok" ? "입장 처리했어요" : result?.kind === "confirm" ? "확인이 필요해요" : "처리하지 못했어요"}>
        {result && (
          <div className="scan-result">
            {(result.w || result.num) && <div className="big num">{result.w?.number ?? result.num}번</div>}
            <p style={{ fontWeight: 700, marginTop: 6 }}>{result.title}</p>
            {result.desc && <p className="sub small" style={{ marginTop: 4 }}>{result.desc}</p>}
          </div>
        )}
        <div className="btns">
          <button className="btn" onClick={() => setResult(null)}>{result?.kind === "confirm" ? "취소" : "확인"}</button>
          {result?.kind === "error" && result.w?.status === "NO_SHOW" && (
            <button
              className="btn primary"
              onClick={() => {
                attempt(() => rejoinWaiting(result.w!.id, "NEXT", "늦게 도착(대기표 스캔)"), `${result.w!.number}번을 다음 순서로 다시 넣었어요`);
                setResult(null);
              }}
            >
              다음 순서로 다시 넣기
            </button>
          )}
          {result?.kind === "confirm" && (
            <button
              className="btn primary"
              onClick={() => {
                attempt(() => enterByScan(result.w!.id, SOURCE_LABEL[result.source!]), `${result.w!.number}번 입장 완료`);
                setResult(null);
              }}
            >
              입장 처리
            </button>
          )}
        </div>
      </Sheet>
    </main>
  );
}

type ScanResult = { kind: "ok" | "error" | "confirm"; title: string; desc?: string; w?: Waiting; num?: number; source?: ScanSource };

function AddSheet({ open, onClose, storeId, onDone }: { open: boolean; onClose: () => void; storeId: string; onDone: (num: number, entered: boolean) => void }) {
  const [party, setParty] = useState(2);
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (enterNow: boolean) => {
    if (phone && !isValidPhone(phone)) return setErr("휴대폰 번호 형식을 확인해 주세요.");
    let r;
    setBusy(true);
    try {
      r = await addWaiting({ party, phone, note: "", source: "STAFF", notifyConsent: false, enterNow }, storeId);
    } catch (e) {
      setBusy(false);
      return setErr((e as Error).message);
    }
    setBusy(false);
    if (!r.ok) return setErr(r.reason === "DUPLICATE" ? `이미 ${r.waiting?.number}번으로 대기 중이에요.` : "등록할 수 없어요.");
    onDone(r.waiting.number, enterNow);
    setPhone("");
    setErr("");
    setParty(2);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="현장 손님 등록">
      <p className="sub small" style={{ marginBottom: 12 }}>줄이 없으면 '바로 입장', 기다려야 하면 '대기 등록'을 눌러 주세요.</p>
      <div className="stack">
        <div className="field">
          <label>인원</label>
          <div className="stepper">
            <button className="icon-btn" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label="인원 줄이기">−</button>
            <b className="num">{party}명</b>
            <button className="icon-btn" onClick={() => setParty((p) => Math.min(20, p + 1))} aria-label="인원 늘리기">+</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="ph">연락처(선택 · 휴대폰이 없으면 비워 두세요)</label>
          <input id="ph" className={`input ${err ? "error" : ""}`} inputMode="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {err && <p className="err">{err}</p>}
      </div>
      <div className="btns">
        <button className="btn" disabled={busy} onClick={() => submit(true)}>바로 입장</button>
        <button className="btn primary" disabled={busy} onClick={() => submit(false)}>대기 등록</button>
      </div>
    </Sheet>
  );
}
