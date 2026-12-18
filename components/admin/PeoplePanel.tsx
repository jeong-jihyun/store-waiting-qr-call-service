"use client";
import { useState } from "react";
import { DeviceKind, StaffRole, addStaff, deviceOnline, reissueInvite, removeDevice, setStaffActive, useDemo, useNow } from "@/lib/data.ts";
import { attempt, hm, mins, toast } from "@/components/ui.tsx";

const KIND: Record<DeviceKind, string> = { STORE: "호출 화면", TV: "TV 화면", SCANNER: "스캐너" };

export function ago(t: number, now: number) {
  const m = mins(t, now);
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : `${hm(t)}`;
}

export function DeviceList({ now }: { now: number }) {
  const s = useDemo();
  if (!s) return null;
  const devices = s.all.devices.filter((d) => d.storeId === s.storeId).sort((a, b) => b.lastSeen - a.lastSeen);
  if (!devices.length) return <p className="sub">아직 연결된 기기가 없어요. 매장 호출·TV 화면을 열면 자동으로 등록돼요.</p>;
  return (
    <div className="list">
      {devices.map((d) => {
        const on = deviceOnline(d, now);
        return (
          <div key={d.id} className="row">
            <span className={`chip ${on ? "green" : "red"}`}>{on ? "정상" : "끊김"}</span>
            <div className="body">
              <div className="title ellipsis" style={{ fontSize: 15 }}>{d.name}</div>
              <div className="sub small ellipsis">
                {KIND[d.kind]} · {d.detail} · 마지막 신호 {ago(d.lastSeen, now)}
              </div>
            </div>
            <div className="actions">
              <button className="btn sm" onClick={() => attempt(() => removeDevice(d.id, s.storeId), "기기를 목록에서 뺐어요")}>빼기</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PeoplePanel() {
  const s = useDemo();
  const now = useNow(30000);
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("STAFF");
  if (!s) return null;
  const staff = s.all.staff.filter((x) => x.storeId === s.storeId);
  return (
    <div className="grid-2">
      <section className="card">
        <div className="card-title">
          <h2>직원</h2>
          <span className="sub small">{staff.filter((x) => x.active).length}명 사용 중</span>
        </div>
        <div className="list">
          {staff.map((x) => (
            <div key={x.id} className="row">
              <span className={`chip ${x.active ? (x.role === "MANAGER" ? "green" : "blue") : "gray"}`}>{x.active ? (x.role === "MANAGER" ? "관리자" : "직원") : "중지"}</span>
              <div className="body">
                <div className="title ellipsis" style={{ fontSize: 15 }}>{x.name}</div>
                <div className="sub small num">초대 코드 {x.inviteCode}</div>
              </div>
              <div className="actions">
                <button className="btn sm" onClick={() => attempt(() => reissueInvite(x.id, s.storeId), "초대 코드를 새로 만들었어요")}>코드 재발급</button>
                <button className="btn sm" onClick={() => attempt(() => setStaffActive(x.id, !x.active, s.storeId))}>{x.active ? "중지" : "다시 사용"}</button>
              </div>
            </div>
          ))}
        </div>
        <div className="scan-bar" style={{ marginTop: 16 }}>
          <input className="input" maxLength={20} placeholder="직원 이름" value={name} onChange={(e) => setName(e.target.value)} aria-label="직원 이름" />
          <select className="input" style={{ flex: "0 0 110px", minWidth: 0 }} value={role} onChange={(e) => setRole(e.target.value as StaffRole)} aria-label="권한">
            <option value="STAFF">직원</option>
            <option value="MANAGER">관리자</option>
          </select>
          <button className="btn primary" onClick={async () => { if (!name.trim()) return toast("이름을 입력해 주세요"); if (await attempt(() => addStaff(name, role, s.storeId), "직원을 추가했어요. 초대 코드를 전달해 주세요")) setName(""); }}>
            추가
          </button>
        </div>
        <p className="sub small" style={{ marginTop: 8 }}>로그인(구글·카카오·네이버) 후 초대 코드를 넣으면 이 매장에 연결돼요(2단계에서 실제 연결).</p>
      </section>
      <section className="card">
        <div className="card-title">
          <h2>기기</h2>
        </div>
        <DeviceList now={now} />
        <p className="sub small" style={{ marginTop: 12 }}>호출·TV 화면은 30초마다 신호를 보내요. 2분 넘게 신호가 없으면 '끊김'으로 표시해요. 스캐너는 마지막으로 읽은 시각을 보여 줘요.</p>
      </section>
    </div>
  );
}
