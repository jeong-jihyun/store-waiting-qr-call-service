"use client";
import { useEffect, useRef, useState } from "react";
import { PushState, armAudio, buzz, chime, enablePush, flashTitle, pushState } from "@/lib/alerts.ts";
import { CALLING, FINISHED, estimateWait, hoursLabel, isValidPhone, queueOrder, turnMinutes } from "@/lib/queue.ts";
import type { StoreView } from "@/lib/data.ts";
import { LIVE, isOpenNow, addWaiting, findByTicket, getMyTicket, guestCancel, guestDefer, isClosedToday, setMyTicket, useDemo, useNow } from "@/lib/data.ts";
import { QrImage } from "@/components/QrImage.tsx";
import { Icon, Loading, Logo, Sheet, StatusChip, attempt, hm, toast } from "@/components/ui.tsx";

export default function GuestPage() {
  const s = useDemo();
  const [mine, setMine] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [noStore, setNoStore] = useState(false);
  useEffect(armAudio, []);
  useEffect(() => {
    // 대기표 QR(?t=)로 다시 열면 그 대기표를 보여 준다
    const q = new URLSearchParams(window.location.search);
    const t = q.get("t")?.toUpperCase() ?? null;
    const sid = q.get("s") ?? "";
    if (LIVE) {
      if (!sid) setNoStore(true);
      if (t) setMyTicket(t, sid);
      setMine(t ?? getMyTicket(sid));
    } else {
      const byTicket = t ? findByTicket(t) : undefined;
      if (byTicket) setMyTicket(byTicket.id);
      setMine(byTicket?.id ?? getMyTicket());
    }
    setReady(true);
  }, []);
  if (noStore)
    return (
      <div className="guest">
        <div className="guest-wrap">
          <section className="card stack">
            <h2 style={{ fontSize: 20 }}>매장 입구의 QR을 찍어 주세요</h2>
            <p className="sub">대기 접수는 매장마다 따로 받아요. 매장에 붙어 있는 곧차례 QR로 다시 들어와 주세요.</p>
          </section>
        </div>
      </div>
    );
  if (!s || !ready) return <Loading />;
  const go = (t: string | null) => {
    setMyTicket(t, s.storeId);
    if (LIVE) window.location.replace(`/guest?s=${s.storeId}${t ? `&t=${t}` : ""}`);
    else setMine(t);
  };
  const w = mine ? s.waitings.find((x) => x.id === mine) : undefined;
  return (
    <div className="guest">
      <div className="guest-wrap">
        <div className="guest-head">
          <Logo />
          <div style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: "block" }}>{s.settings.storeName}</b>
            <span className="sub small">곧차례 대기 접수{LIVE ? "" : " · 체험 화면"}</span>
          </div>
        </div>
        {w ? (
          <Ticket s={s} id={w.id} onDone={() => go(null)} />
        ) : (
          <div className="stack">
            <QueueNow s={s} />
            <JoinForm s={s} onJoined={(id) => go(id)} />
          </div>
        )}
      </div>
    </div>
  );
}

/** QR을 찍자마자 보이는 지금 대기 현황(접수 전) */
function QueueNow({ s }: { s: StoreView }) {
  useNow(15000);
  const order = queueOrder(s.waitings);
  const calling = s.waitings.filter((w) => CALLING.includes(w.status)).sort((a, b) => (b.calledAt ?? 0) - (a.calledAt ?? 0));
  const est = (order.length + (calling.length ? 1 : 0)) * turnMinutes(s.waitings, s.settings).minutes;
  return (
    <section className="card queue-now" aria-label="지금 대기 현황">
      <div className="queue-now-grid">
        <div>
          <span className="sub small">지금 대기</span>
          <b className="num">{order.length}팀</b>
        </div>
        <div>
          <span className="sub small">지금 접수하면</span>
          <b className="num">{order.length ? `약 ${est}분` : "바로"}</b>
        </div>
        <div>
          <span className="sub small">입장 중</span>
          <b className="num brand">{calling.length ? calling.slice(0, 2).map((w) => w.number).join("·") + "번" : "—"}</b>
        </div>
      </div>
      {order.length > 0 && (
        <p className="sub small num" style={{ marginTop: 10 }}>
          대기순: {order.slice(0, 8).map((w) => `${w.number}번`).join(" · ")}
          {order.length > 8 ? ` 외 ${order.length - 8}팀` : ""}
        </p>
      )}
    </section>
  );
}

function JoinForm({ s, onJoined }: { s: StoreView; onJoined: (id: string) => void }) {
  const [party, setParty] = useState(2);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [privacy, setPrivacy] = useState(false);
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState<{ phone?: string; privacy?: string; form?: string }>({});
  const holiday = isClosedToday(s.settings);
  const offHours = !isOpenNow(s.settings);
  const closed = holiday || offHours || s.settings.accept !== "OPEN";

  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const e: typeof err = {};
    if (!isValidPhone(phone)) e.phone = "휴대폰 번호를 정확히 입력해 주세요. (예: 010-1234-5678)";
    if (!privacy) e.privacy = "개인정보 처리 안내를 확인해 주세요.";
    setErr(e);
    if (e.phone || e.privacy) return;
    // 알림 동의 시: 버튼을 누른 그 순간에 휴대폰 알림 허용을 물어본다(브라우저는 누름 직후에만 허용 창을 띄움)
    let wantPush = false;
    if (notify && LIVE && pushState() === "off") {
      wantPush = (await Notification.requestPermission().catch(() => "default")) === "granted";
    } else if (notify && LIVE && pushState() === "on") wantPush = true;
    setBusy(true);
    let r;
    try {
      r = await addWaiting({ party, phone, note, source: "QR", notifyConsent: notify }, s.storeId);
    } catch (x) {
      setBusy(false);
      return setErr({ form: (x as Error).message });
    }
    setBusy(false);
    if (r.ok) {
      toast(`${r.waiting.number}번으로 접수됐어요${wantPush ? " · 알림을 켰어요" : ""}`);
      if (wantPush) await enablePush(s.storeId, r.waiting.id).catch(() => toast("알림 연결에 실패했어요. 대기표 화면에서 '알림 켜기'를 눌러 주세요"));
      return onJoined(r.waiting.id);
    }
    if (r.reason === "DUPLICATE" && r.waiting) {
      toast(`이미 ${r.waiting.number}번으로 기다리고 있어요`);
      return onJoined(r.waiting.id);
    }
    if (r.reason === "HOLIDAY") return setErr({ form: "오늘은 정기 휴무일이에요." });
    if (r.reason === "HOURS") return setErr({ form: `지금은 접수 시간이 아니에요(${hoursLabel(s.settings)}).` });
    setErr({ form: r.reason === "FULL" ? "지금은 대기가 가득 찼어요. 잠시 후 다시 시도해 주세요." : "지금은 접수를 받지 않아요." });
  };

  if (closed)
    return (
      <section className="card stack">
        <h2 style={{ fontSize: 20 }}>{holiday ? "오늘은 정기 휴무일이에요" : s.settings.accept === "PAUSED" ? "잠시 접수를 멈췄어요" : s.settings.accept === "CLOSED" ? "오늘 접수가 마감됐어요" : "지금은 접수 시간이 아니에요"}</h2>
        <p className="sub">매장 직원에게 문의해 주세요. 접수 시간 {hoursLabel(s.settings)}</p>
      </section>
    );

  return (
    <section className="card stack">
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 800 }}>줄 서지 말고 휴대폰으로 기다리세요</h2>
        <p className="sub small" style={{ marginTop: 4 }}>
          앞 {s.settings.notifyAhead}팀 남으면 알려 드려요. 호출 후 {s.settings.responseMinutes}분 안에 매장 입구로 와 주세요.
        </p>
      </div>
      <div className="field">
        <label>인원</label>
        <div className="stepper">
          <button className="icon-btn" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label="인원 줄이기">−</button>
          <b className="num">{party}명</b>
          <button className="icon-btn" onClick={() => setParty((p) => Math.min(20, p + 1))} aria-label="인원 늘리기">+</button>
        </div>
      </div>
      <div className="field">
        <label htmlFor="gp">휴대폰 번호</label>
        <input id="gp" className={`input num ${err.phone ? "error" : ""}`} inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
        {err.phone && <span className="err">{err.phone}</span>}
      </div>
      <div className="field">
        <label htmlFor="gn">요청사항(선택)</label>
        <input id="gn" className="input" maxLength={60} placeholder="예: 유아 의자" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <label className="check">
          <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
          <span>
            (필수) 개인정보 처리 안내를 확인했어요
            <br />
            <span className="sub small">수집: 휴대폰 번호·인원 / 목적: 대기 순서 안내·호출·매장 연락 / 보관: 대기 종료 30일 후 자동 삭제</span>
          </span>
        </label>
        {err.privacy && <span className="err">{err.privacy}</span>}
        <label className="check">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span>
            (선택) 곧 차례·호출 알림 받기
            <br />
            <span className="sub small">접수할 때 휴대폰 알림 허용을 물어봐요. 허용하면 화면을 꺼 두어도 알림이 와요.</span>
          </span>
        </label>
      </div>
      {err.form && <p className="notice small"><Icon name="alert" />{err.form}</p>}
      <button className="btn primary block" onClick={submit} disabled={busy}>{busy ? "접수 중…" : "대기 접수하기"}</button>
      <p className="sub small">{LIVE ? "번호는 대기 안내와 호출 연락에만 써요. 매장 직원이 필요할 때 전화할 수 있어요." : "체험 화면이라 실제로 문자가 가지 않고, 번호는 이 브라우저에만 저장돼요."}</p>
    </section>
  );
}

function Ticket({ s, id, onDone }: { s: StoreView; id: string; onDone: () => void }) {
  const now = useNow(10000);
  const [ask, setAsk] = useState<null | "cancel" | "defer">(null);
  const w = s.waitings.find((x) => x.id === id)!;
  const est = estimateWait(s.waitings, id, s.settings);
  const calling = CALLING.includes(w.status);
  const finished = FINISHED.includes(w.status);
  const canDefer = !calling && !finished && w.deferCount < s.settings.deferLimit;

  // 상태가 '곧 차례·호출'로 바뀌면 소리·진동·탭 제목으로 알림(화면을 켜 둔 경우)
  const prev = useRef(w.status);
  const recalls = useRef(w.recallCount);
  useEffect(() => {
    const was = prev.current;
    const again = w.recallCount > recalls.current;
    prev.current = w.status;
    recalls.current = w.recallCount;
    if (w.status === was && !again) return;
    if (w.status === "NOTIFIED") {
      chime(false);
      buzz(false);
      flashTitle("곧 차례예요");
    } else if (w.status === "CALLED" || w.status === "RECALLED") {
      chime(true);
      buzz(true);
      flashTitle("지금 입장해 주세요");
    }
  }, [w.status, w.recallCount]);

  const [push, setPush] = useState<PushState>("unsupported");
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => setPush(w.pushSub ? "on" : pushState() === "on" ? "off" : pushState()), [w.pushSub]);

  return (
    <div className="stack">
      {calling && (
        <p className="notice" style={{ background: "var(--red-bg)", color: "var(--red)", fontWeight: 700 }}>
          <Icon name="alert" />
          지금 입장할 차례예요! {s.settings.responseMinutes}분 안에 매장 입구로 와 주세요. (호출 {hm(w.calledAt)})
        </p>
      )}
      {w.orderNotice && !calling && !finished && now - w.orderNotice.at < 30 * 60000 && (
        <p className="notice info">
          <Icon name="info" />
          매장 사정으로 순서가 조정됐어요(내 앞 {w.orderNotice.before}팀 → {w.orderNotice.after}팀). 불편을 드려 죄송해요.
        </p>
      )}
      {w.status === "NOTIFIED" && (
        <p className="notice"><Icon name="info" />곧 차례예요. 매장 근처에서 기다려 주세요.</p>
      )}
      <section className="card ticket">
        <p className="sub small">내 대기번호</p>
        <div className="big num">{w.number}번</div>
        <div style={{ margin: "8px 0 4px" }}>
          <StatusChip status={w.status} />
        </div>
        <p className="sub">{w.party}명 · {hm(w.createdAt)} 접수</p>
        {!finished && (
          <div className="ticket-qr">
            <QrImage value={`${location.origin}/guest?s=${w.storeId}&t=${w.ticket}`} size={176} label={`${w.number}번 대기표 QR`} />
            <p className="sub small">입장할 때 직원에게 이 QR을 보여 주세요</p>
          </div>
        )}
        {!finished && !calling && (
          <div className="ticket-stats">
            <div className="metric"><b className="num">{est.ahead}팀</b><span>내 앞</span></div>
            <div className="metric"><b className="num">약 {est.minutes}분</b><span>예상(추정)</span></div>
          </div>
        )}
        {!finished && !calling && (
          <p className="sub small" style={{ marginTop: 10 }}>
            {hm(now)} 기준 · 최근 입장 속도로 계산한 추정값이며 입장 시간을 보장하지 않아요.
          </p>
        )}
        {finished && (
          <p style={{ marginTop: 12 }}>
            {w.status === "ENTERED" ? "입장이 완료됐어요. 맛있게 드세요!" : w.status === "CANCELLED" ? "대기가 취소됐어요." : "호출에 응답이 없어 대기가 종료됐어요. 직원에게 문의해 주세요."}
          </p>
        )}
      </section>
      {LIVE && !finished && push !== "unsupported" && (
        <section className="card push-card">
          {push === "on" ? (
            <p className="small"><Icon name="check" /> 휴대폰 알림이 켜져 있어요. 화면을 꺼 두어도 곧 차례·호출을 알려 드려요.</p>
          ) : push === "ios-home" ? (
            <p className="small">아이폰은 공유 버튼 → <b>'홈 화면에 추가'</b> 후 그 아이콘으로 열면 알림을 받을 수 있어요. 지금은 이 화면을 켜 두시면 소리·진동으로 알려 드려요.</p>
          ) : push === "denied" ? (
            <p className="small">휴대폰 알림이 꺼져 있어요(브라우저 설정에서 허용 가능). 이 화면을 켜 두시면 소리·진동으로 알려 드려요.</p>
          ) : (
            <>
              <p className="small">화면을 꺼 두어도 차례가 오면 휴대폰 알림으로 알려 드릴까요?</p>
              <button
                className="btn primary block"
                disabled={pushBusy}
                onClick={async () => {
                  setPushBusy(true);
                  if (await attempt(() => enablePush(s.storeId, w.id), "알림을 켰어요")) setPush("on");
                  else setPush(pushState());
                  setPushBusy(false);
                }}
              >
                {pushBusy ? "알림 켜는 중…" : "휴대폰 알림 받기"}
              </button>
            </>
          )}
        </section>
      )}
      {!finished && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button className="btn" disabled={!canDefer} onClick={() => setAsk("defer")}>
            순서 미루기
          </button>
          <button className="btn danger" onClick={() => setAsk("cancel")}>
            대기 취소
          </button>
        </div>
      )}
      {finished && (
        <button className="btn primary block" onClick={onDone}>
          새로 접수하기
        </button>
      )}
      <p className="sub small" style={{ textAlign: "center" }}>
        이 화면을 켜 두면 상태가 바로 바뀌어요 · 마지막 변경 {hm(w.events.at(-1)!.at)}
      </p>
      <Sheet open={ask === "defer"} onClose={() => setAsk(null)} title="순서를 미룰까요?">
        <p className="sub">
          뒤로 {s.settings.deferSteps}팀 이동해요. 미루기는 {s.settings.deferLimit}회만 가능하고 되돌릴 수 없어요.
        </p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button
            className="btn primary"
            onClick={() => {
              setAsk(null);
              attempt(() => guestDefer(id, s.storeId), `뒤로 ${s.settings.deferSteps}팀 미뤘어요`);
            }}
          >
            미루기
          </button>
        </div>
      </Sheet>
      <Sheet open={ask === "cancel"} onClose={() => setAsk(null)} title="대기를 취소할까요?">
        <p className="sub">취소하면 순서가 사라지고 되돌릴 수 없어요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button
            className="btn primary"
            onClick={() => {
              setAsk(null);
              attempt(() => guestCancel(id, s.storeId), "대기를 취소했어요");
            }}
          >
            대기 취소
          </button>
        </div>
      </Sheet>
    </div>
  );
}
