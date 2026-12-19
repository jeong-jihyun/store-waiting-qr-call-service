"use client";
// 매장 앱(안드로이드)에서만: 이 기기 요금제로 '곧 차례'·'호출' 문자를 자동으로 보냄
// 여러 기기가 동시에 보내지 않도록 기기마다 켜고 끔(기본 꺼짐)
import { useEffect, useRef, useState } from "react";
import type { StoreSettings, Waiting } from "@/lib/queue.ts";
import { smsText } from "@/lib/sms.ts";
import { appInfo, askSmsPermission, onAppMessage, postToApp } from "@/lib/appBridge.ts";
import { toast } from "./ui.tsx";

const SEND_ON = ["NOTIFIED", "CALLED", "RECALLED"];
type Pref = { on: boolean; pushToo: boolean };

export function AutoSms({ storeId, waitings, settings }: { storeId: string; waitings: Waiting[]; settings: StoreSettings }) {
  const key = `nextcall-auto-sms:${storeId}`;
  const [pref, setPref] = useState<Pref>({ on: false, pushToo: false });
  const [app, setApp] = useState<ReturnType<typeof appInfo>>(null);
  const prev = useRef<Map<string, string> | null>(null);
  const sent = useRef(new Set<string>());

  useEffect(() => {
    setApp(appInfo());
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      if (v) setPref(v);
    } catch {}
    return onAppMessage((m) => {
      if (m.type === "smsResult" && !m.ok) toast(`문자를 보내지 못했어요: ${m.error ?? "알 수 없는 오류"}`);
    });
  }, [key]);

  const save = (p: Pref) => {
    setPref(p);
    try {
      localStorage.setItem(key, JSON.stringify(p));
    } catch {}
  };

  // 상태가 '곧 차례'·'호출'로 바뀌는 순간에만 한 번 보냄(화면을 처음 열 때 이미 그 상태인 손님은 보내지 않음)
  useEffect(() => {
    const cur = new Map(waitings.map((w) => [w.id, `${w.status}:${w.recallCount}`]));
    const before = prev.current;
    prev.current = cur;
    if (!before || !pref.on || !app?.sms) return;
    for (const w of waitings) {
      const k = `${w.status}:${w.recallCount}`;
      if (!w.phone || !SEND_ON.includes(w.status) || before.get(w.id) === k) continue;
      if (w.pushSub && !pref.pushToo) continue;
      const id = `${w.id}:${k}`;
      if (sent.current.has(id)) continue;
      sent.current.add(id);
      postToApp({ type: "sms", phone: w.phone, text: smsText(w, settings), key: id });
    }
  }, [waitings, pref, app, settings]);

  if (!app) return null;
  if (!app.sms)
    return (
      <section className="card" style={{ order: 10 }}>
        <p className="sub small">아이폰 앱은 문자를 자동으로 보낼 수 없어요(애플 정책). 호출 카드의 &apos;문자 보내기&apos;를 눌러 보내 주세요.</p>
      </section>
    );
  return (
    <section className="card stack" style={{ order: 10 }}>
      <div className="card-title" style={{ marginBottom: 0 }}>
        <h2>자동 문자</h2>
        <span className={`chip ${pref.on ? "green" : "gray"}`}>{pref.on ? "켜짐" : "꺼짐"}</span>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={pref.on}
          onChange={async (e) => {
            if (!e.target.checked) return save({ ...pref, on: false });
            const ok = await askSmsPermission();
            if (!ok) return toast("문자 보내기 권한을 허용해야 켤 수 있어요");
            save({ ...pref, on: true });
            toast("이 기기에서 자동 문자를 보내요");
          }}
        />
        <span>
          <b>이 기기에서 자동 문자 보내기</b>
          <br />
          <span className="sub small">손님이 &apos;곧 차례&apos;·&apos;호출&apos;이 되면 이 휴대폰 요금제로 문자가 나가요. 매장에서 한 기기만 켜 주세요.</span>
        </span>
      </label>
      {pref.on && (
        <label className="check">
          <input type="checkbox" checked={pref.pushToo} onChange={(e) => save({ ...pref, pushToo: e.target.checked })} />
          <span>
            <b>푸시 알림을 켠 손님에게도 보내기</b>
            <br />
            <span className="sub small">끄면 푸시를 못 받는 손님에게만 보내서 문자 수를 줄여요.</span>
          </span>
        </label>
      )}
    </section>
  );
}
