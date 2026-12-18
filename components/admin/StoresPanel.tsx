"use client";
import { useState } from "react";
import { QUEUED } from "@/lib/queue.ts";
import { addStore, deleteStore, isClosedToday, selectStore, useDemo } from "@/lib/demoStore.ts";
import { Sheet, toast } from "@/components/ui.tsx";

const ACCEPT = { OPEN: "접수 중", PAUSED: "일시중지", CLOSED: "마감" } as const;

export function StoresPanel() {
  const s = useDemo();
  const [name, setName] = useState("");
  const [del, setDel] = useState<string | null>(null);
  if (!s) return null;
  const { all } = s;
  const origin = typeof location !== "undefined" ? location.origin : "";

  return (
    <div className="stack">
      <section className="card">
        <div className="card-title">
          <h2>매장 목록</h2>
          <span className="sub small">{all.stores.length}곳</span>
        </div>
        <div className="list">
          {all.stores.map((st) => {
            const queued = all.waitings.filter((w) => w.storeId === st.id && QUEUED.includes(w.status)).length;
            const on = st.id === s.storeId;
            const holiday = isClosedToday(st.settings);
            return (
              <div key={st.id} className="row">
                <span className={`chip ${holiday ? "gray" : st.settings.accept === "OPEN" ? "green" : "orange"}`}>{holiday ? "휴무" : ACCEPT[st.settings.accept]}</span>
                <div className="body" onClick={() => selectStore(st.id)} role="button" tabIndex={0}>
                  <div className="title ellipsis">{st.settings.storeName}</div>
                  <div className="sub small ellipsis num">
                    {st.settings.openTime}~{st.settings.closeTime} · 대기 {queued}팀 · 다음 {st.nextNumber}번
                  </div>
                </div>
                <div className="actions">
                  {on ? (
                    <span className="chip outline">관리 중</span>
                  ) : (
                    <button className="btn sm" onClick={() => { selectStore(st.id); toast(`${st.settings.storeName} 관리로 바꿨어요`); }}>
                      관리하기
                    </button>
                  )}
                  <button className="btn sm danger" onClick={() => setDel(st.id)} aria-label={`${st.settings.storeName} 삭제`}>
                    삭제
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="scan-bar" style={{ marginTop: 16 }}>
          <input className="input" maxLength={30} placeholder="새 매장 이름" value={name} onChange={(e) => setName(e.target.value)} aria-label="새 매장 이름" />
          <button
            className="btn primary"
            onClick={() => {
              if (!name.trim()) return toast("매장 이름을 입력해 주세요");
              addStore(name);
              setName("");
              toast("매장을 추가했어요. 영업 탭에서 접수를 열어 주세요");
            }}
          >
            매장 추가
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-title">
          <h2>{s.settings.storeName} 화면 주소</h2>
        </div>
        <p className="sub small" style={{ marginBottom: 10 }}>매장마다 주소가 달라요. 기기에 아래 주소를 열어 두세요.</p>
        <dl className="kv">
          <dt>고객 접수</dt>
          <dd className="ellipsis"><a href={`/guest?s=${s.storeId}`} target="_blank" style={{ color: "var(--brand)" }}>{origin}/guest?s={s.storeId}</a></dd>
          <dt>매장 호출</dt>
          <dd className="ellipsis"><a href={`/store?s=${s.storeId}`} target="_blank" style={{ color: "var(--brand)" }}>{origin}/store?s={s.storeId}</a></dd>
          <dt>매장 TV</dt>
          <dd className="ellipsis"><a href={`/display?s=${s.storeId}`} target="_blank" style={{ color: "var(--brand)" }}>{origin}/display?s={s.storeId}</a></dd>
        </dl>
      </section>

      <Sheet open={!!del} onClose={() => setDel(null)} title="매장을 삭제할까요?">
        <p className="sub">
          {all.stores.find((x) => x.id === del)?.settings.storeName}의 설정·직원·기기·기록이 모두 지워지고 되돌릴 수 없어요. 진행 중인 대기가 있으면 삭제되지 않아요.
        </p>
        <div className="btns">
          <button className="btn" onClick={() => setDel(null)}>돌아가기</button>
          <button
            className="btn primary"
            onClick={() => {
              try {
                deleteStore(del!);
                toast("매장을 삭제했어요");
              } catch (e) {
                toast((e as Error).message);
              }
              setDel(null);
            }}
          >
            삭제
          </button>
        </div>
      </Sheet>
    </div>
  );
}
