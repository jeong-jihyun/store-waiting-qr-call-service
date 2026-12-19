"use client";
import { useState } from "react";
import { ErrorKind, LIVE, retryNotice, pauseAllStores, repairQueue, resetNumbering, resolveError, useDemo, useNow } from "@/lib/data.ts";
import { Icon, Sheet, attempt, hm, toast } from "@/components/ui.tsx";
import { DeviceList } from "./PeoplePanel.tsx";

const KIND: Record<ErrorKind, string> = { SCAN: "스캔", NOTIFY: "알림", DEVICE: "기기", SYSTEM: "시스템" };

const GUIDE: { q: string; a: string[] }[] = [
  { q: "핸드 스캐너가 읽어도 반응이 없어요", a: ["스캐너 전원·블루투스 연결 표시등 확인", "호출 화면을 한 번 눌러 화면이 선택된 상태인지 확인", "스캐너가 '키보드(HID) 모드'·끝에 Enter 보내기로 설정됐는지 확인", "급하면 호출 화면 입력칸에 대기번호를 직접 입력"] },
  { q: "카메라 QR이 검은 화면이에요", a: ["다른 앱이 카메라를 쓰고 있지 않은지 확인", "브라우저 설정에서 카메라 권한 허용", "화면을 닫았다가 다시 열기(자동으로 한 번 더 시도함)"] },
  { q: "TV 화면 번호가 안 바뀌어요", a: ["기기 상태에서 TV가 '끊김'인지 확인", "TV 브라우저 새로고침", "인터넷 연결 확인"] },
  { q: "인터넷이 끊겼어요", a: ["관리자 화면에서 '전체 접수 중지'", "남은 손님은 대기번호를 불러 직접 안내", "복구 후 '대기열 복구' 실행"] },
];

export function IncidentPanel() {
  const s = useDemo();
  const now = useNow(30000);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState<null | "pause" | "renumber">(null);
  if (!s) return null;
  const notices = (s.all.notices ?? []).filter((n) => n.storeId === s.storeId);
  const errors = s.all.errors.filter((e) => e.storeId === s.storeId && (all || !e.resolved));

  return (
    <div className="stack">
      <div className="grid-2">
        <section className="card">
          <div className="card-title">
            <h2>기기 연결 상태</h2>
          </div>
          <DeviceList now={now} />
        </section>
        <section className="card">
          <div className="card-title">
            <h2>비상 조치</h2>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <button className="btn danger block" onClick={() => setAsk("pause")}>전체 매장 접수 중지</button>
            <button
              className="btn block"
              onClick={() =>
                attempt(async () => {
                  const r = await repairQueue(s.storeId);
                  toast(`대기 ${r.reordered}팀 순서를 정리했어요${r.duplicates ? ` · 중복 번호 ${r.duplicates}건 확인 필요` : ""}`);
                })
              }
            >
              대기열 복구
            </button>
            <button className="btn block" onClick={() => setAsk("renumber")}>번호 1번부터 다시 시작</button>
          </div>
          <p className="sub small" style={{ marginTop: 10 }}>대기열 복구는 순서를 접수 순으로 다시 맞추고 다음 번호가 겹치지 않게 바로잡아요.</p>
        </section>
      </div>

      <section className="card">
        <div className="card-title">
          <h2>오류 기록</h2>
          <button className="btn sm ghost" onClick={() => setAll(!all)}>{all ? "해결 안 된 것만" : "전체 보기"}</button>
        </div>
        {errors.length ? (
          <div className="list">
            {errors.map((e) => (
              <div key={e.id} className="row">
                <span className={`chip ${e.resolved ? "gray" : "red"}`}>{KIND[e.kind]}</span>
                <div className="body">
                  <div className="small">{e.message}</div>
                  <div className="sub small num">{hm(e.at)}{e.resolved ? " · 해결됨" : ""}</div>
                </div>
                <div className="actions">
                  <button className="btn sm" onClick={() => attempt(() => resolveError(e.id, !e.resolved, s.storeId))}>{e.resolved ? "다시 열기" : "해결"}</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="notice ok small"><Icon name="check" />해결 안 된 오류가 없어요.</p>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          <h2>알림 발송 기록</h2>
          <span className="sub small">최근 50건</span>
        </div>
        {!LIVE ? (
          <p className="sub small">체험판에서는 알림을 실제로 보내지 않아 기록이 없어요.</p>
        ) : notices.length ? (
          <div className="list">
            {notices.slice(0, 20).map((n) => (
              <div key={n.id} className="row">
                <span className={`chip ${n.ok ? "green" : "red"}`}>{n.channel === "PUSH" ? "휴대폰" : "문자"}</span>
                <div className="body">
                  <div className="small"><b>{n.number}번</b> {n.kindLabel} · {n.detail}</div>
                  <div className="sub small num">{hm(n.at)}{n.retried ? " · 다시 보냄" : ""}</div>
                </div>
                {!n.ok && (
                  <div className="actions">
                    <button className="btn sm" onClick={() => attempt(() => retryNotice(n.id, s.storeId), "다시 보냈어요")}>다시 보내기</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="sub small">아직 보낸 알림이 없어요. 손님이 '곧 차례'가 되거나 호출되면 여기에 기록돼요.</p>
        )}
        <p className="sub small" style={{ marginTop: 10 }}>문자·알림톡은 테스트 모드라 실제로 발송하지 않고 기록만 남겨요.</p>
      </section>

      <section className="card">
        <div className="card-title">
          <h2>문제가 생기면</h2>
        </div>
        <div className="stack" style={{ gap: 12 }}>
          {GUIDE.map((g) => (
            <details key={g.q}>
              <summary style={{ fontWeight: 700, cursor: "pointer", minHeight: 32 }}>{g.q}</summary>
              <ol className="small" style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                {g.a.map((x) => <li key={x}>{x}</li>)}
              </ol>
            </details>
          ))}
        </div>
      </section>

      <Sheet open={ask === "pause"} onClose={() => setAsk(null)} title="모든 매장 접수를 멈출까요?">
        <p className="sub">모든 매장의 새 QR 접수가 일시중지돼요. 이미 기다리는 손님은 그대로 호출할 수 있어요. 다시 열 때는 매장마다 '영업' 탭에서 접수 열기를 눌러 주세요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button className="btn primary" onClick={() => { attempt(() => pauseAllStores(), "모든 매장 접수를 멈췄어요"); setAsk(null); }}>접수 중지</button>
        </div>
      </Sheet>
      <Sheet open={ask === "renumber"} onClose={() => setAsk(null)} title="번호를 1번부터 다시 시작할까요?">
        <p className="sub">진행 중인 대기가 없을 때만 가능해요. 오늘 기록에는 같은 번호가 두 번 보일 수 있어요.</p>
        <div className="btns">
          <button className="btn" onClick={() => setAsk(null)}>돌아가기</button>
          <button className="btn primary" onClick={() => { attempt(() => resetNumbering(s.storeId), "다음 손님은 1번이에요"); setAsk(null); }}>다시 시작</button>
        </div>
      </Sheet>
    </div>
  );
}
