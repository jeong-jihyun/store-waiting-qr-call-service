"use client";
// 대기순 바로잡기 도구: 되돌리기 · 미응답 다시 넣기 · 순서 옮기기
import { useState } from "react";
import { FINISHED, QUEUED, REJOIN_LABEL, RejoinAt, STATUS_LABEL, UNDO_MINUTES, Waiting, queueOrder } from "@/lib/queue.ts";
import { moveWaiting, rejoinWaiting, undoWaiting, useDemo } from "@/lib/demoStore.ts";
import { Sheet, mins, toast } from "./ui.tsx";

const UNDO_REASONS = ["직원이 잘못 누름", "손님 요청", "기타"];
const MOVE_REASONS = ["인원에 맞는 자리가 남", "예약·단체 손님", "순서 실수 바로잡기", "기타"];

function Reasons({ list, value, onChange }: { list: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="사유" style={{ flexWrap: "wrap" }}>
      {list.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={value === r ? "on" : ""} onClick={() => onChange(r)}>
          {r}
        </button>
      ))}
    </div>
  );
}

function act(fn: () => void, ok: string) {
  try {
    fn();
    toast(ok);
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}

export function FixTools({ w, now }: { w: Waiting; now: number }) {
  const s = useDemo();
  const [open, setOpen] = useState<null | "undo" | "rejoin" | "move">(null);
  const [reason, setReason] = useState("");
  const [pos, setPos] = useState<number | null>(null);
  const [at, setAt] = useState<RejoinAt>("NEXT");
  if (!s) return null;
  const order = queueOrder(s.waitings);
  const idx = order.findIndex((x) => x.id === w.id);
  const canUndo = FINISHED.includes(w.status) && w.endedAt && now - w.endedAt <= UNDO_MINUTES * 60000;
  const canMove = QUEUED.includes(w.status) && order.length > 1;
  if (!canUndo && w.status !== "NO_SHOW" && !canMove) return null;
  const start = (k: "undo" | "rejoin" | "move") => {
    setReason(k === "rejoin" ? "늦게 도착" : "");
    setPos(null);
    setOpen(k);
  };
  const close = () => setOpen(null);
  const prev = w.events[w.events.length - 1]?.from;

  return (
    <>
      <div className="fix-tools">
        <p className="small" style={{ fontWeight: 700 }}>순서 바로잡기</p>
        <div className="fix-btns">
          {canUndo && (
            <button className="btn sm" onClick={() => start("undo")}>
              {STATUS_LABEL[w.status]} 되돌리기 · {Math.max(0, UNDO_MINUTES - mins(w.endedAt!, now))}분 남음
            </button>
          )}
          {w.status === "NO_SHOW" && <button className="btn sm" onClick={() => start("rejoin")}>다시 넣기</button>}
          {canMove && <button className="btn sm" onClick={() => start("move")}>순서 옮기기 · 지금 {idx + 1}번째</button>}
        </div>
      </div>

      <Sheet open={open === "undo"} onClose={close} title={`${w.number}번 ${STATUS_LABEL[w.status]}을(를) 되돌릴까요?`}>
        <p className="sub small" style={{ marginBottom: 12 }}>
          {prev ? `'${STATUS_LABEL[prev]}' 상태로 돌아가고, 원래 순서 자리로 돌아가요.` : ""} 되돌린 기록은 이력에 남아요.
        </p>
        <Reasons list={UNDO_REASONS} value={reason} onChange={setReason} />
        <div className="btns">
          <button className="btn" onClick={close}>돌아가기</button>
          <button className="btn primary" disabled={!reason} onClick={() => act(() => undoWaiting(w.id, reason), `${w.number}번을 되돌렸어요`) && close()}>되돌리기</button>
        </div>
      </Sheet>

      <Sheet open={open === "rejoin"} onClose={close} title={`${w.number}번을 다시 넣을까요?`}>
        <p className="sub small" style={{ marginBottom: 12 }}>같은 번호로 대기에 돌아가요. 뒤로 밀리는 손님 화면에는 '순서가 조정됐어요'가 표시돼요.</p>
        <div className="stack" style={{ gap: 8 }}>
          {(Object.keys(REJOIN_LABEL) as RejoinAt[]).map((k) => (
            <label key={k} className="check" style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12 }}>
              <input type="radio" name="rejoin" checked={at === k} onChange={() => setAt(k)} />
              <span>{REJOIN_LABEL[k]}</span>
            </label>
          ))}
        </div>
        <div className="btns">
          <button className="btn" onClick={close}>돌아가기</button>
          <button className="btn primary" onClick={() => act(() => rejoinWaiting(w.id, at, reason), `${w.number}번을 ${REJOIN_LABEL[at]}에 넣었어요`) && close()}>다시 넣기</button>
        </div>
      </Sheet>

      <Sheet open={open === "move"} onClose={close} title={`${w.number}번 순서 옮기기`}>
        <p className="sub small" style={{ marginBottom: 10 }}>지금 {idx + 1}번째예요. 어디로 옮길까요?</p>
        <div className="move-grid">
          {[
            ["맨 앞", 0],
            ["한 칸 위", idx - 1],
            ["한 칸 아래", idx + 1],
            ["맨 뒤", order.length - 1],
          ].map(([label, i]) => {
            const n = i as number;
            const off = n < 0 || n >= order.length || n === idx;
            return (
              <button key={label as string} className={`btn sm ${pos === n ? "primary" : ""}`} disabled={off} onClick={() => setPos(n)}>
                {label as string}
              </button>
            );
          })}
        </div>
        <p className="small" style={{ fontWeight: 700, margin: "14px 0 8px" }}>사유(필수)</p>
        <Reasons list={MOVE_REASONS} value={reason} onChange={setReason} />
        <div className="btns">
          <button className="btn" onClick={close}>돌아가기</button>
          <button
            className="btn primary"
            disabled={pos === null || !reason}
            onClick={() => act(() => moveWaiting(w.id, pos!, reason), `${w.number}번을 ${pos! + 1}번째로 옮겼어요`) && close()}
          >
            옮기기
          </button>
        </div>
      </Sheet>
    </>
  );
}
