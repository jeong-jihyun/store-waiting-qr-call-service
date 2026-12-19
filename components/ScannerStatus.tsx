"use client";
// 매장 호출 화면: 스캐너 연결·사용 여부
// - 안드로이드 앱: 블루투스·USB 로 연결된 스캐너를 실제로 확인(연결·끊김 즉시 반영)
// - 웹 브라우저: 연결 목록을 볼 수 없어 '마지막으로 찍힌 스캐너·시각'으로 표시
import { useEffect, useState } from "react";
import { type AppDevices, appInfo, scannerLabel, watchAppDevices } from "@/lib/appBridge.ts";
import { heartbeat } from "@/lib/data.ts";
import type { ScanSource } from "@/lib/scanner.ts";
import { SOURCE_LABEL } from "@/lib/scanner.ts";
import { hm } from "./ui.tsx";

const IN_USE_MS = 10 * 60 * 1000; // 10분 안에 찍었으면 '사용 중'

export function ScannerStatus({ storeId, lastScan, now, seen }: { storeId: string; lastScan: { at: number; source: ScanSource } | null; now: number; seen?: { name: string; lastSeen: number } }) {
  const [app, setApp] = useState<ReturnType<typeof appInfo>>(null);
  const [dev, setDev] = useState<AppDevices | null>(null);

  useEffect(() => {
    const a = appInfo();
    setApp(a);
    if (!a) return;
    return watchAppDevices(setDev);
  }, []);

  // 연결된 스캐너를 관리자 '기기 상태'에 1분마다 알림
  const names = (dev?.scanners ?? []).map((x) => scannerLabel(x.name));
  const key = names.join("|");
  useEffect(() => {
    if (!names.length) return;
    const beat = () => names.forEach((n) => heartbeat("SCANNER", n, n, storeId));
    beat();
    const t = setInterval(beat, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, storeId]);

  const used = lastScan && lastScan.source !== "MANUAL" ? lastScan : null;
  const inUse = !!used && now - used.at < IN_USE_MS;
  const usedText = used ? `${hm(used.at)} 마지막 사용` : "아직 사용 안 함";

  // 안드로이드 앱: 실제 연결 목록
  if (app && dev && !dev.unsupported) {
    const rows = [...names.map((n) => ({ name: n, conn: true })), ...(dev.dataWedge ? [{ name: "Zebra 내장 스캐너", conn: true }] : [])];
    return (
      <div className="scanner-status" aria-live="polite">
        {rows.length === 0 ? (
          <div className="scanner-row warn">
            <span className="dot off" aria-hidden />
            <b>연결된 스캐너 없음</b>
            <span className="sub small ellipsis">태블릿 블루투스 설정에서 스캐너를 연결해 주세요</span>
          </div>
        ) : (
          rows.map((r) => (
            <div key={r.name} className="scanner-row">
              <span className={`dot ${inUse ? "on" : "idle"}`} aria-hidden />
              <b className="ellipsis">{r.name}</b>
              <span className={`chip ${inUse ? "green" : "gray"}`}>{inUse ? "사용 중" : "연결됨"}</span>
              <span className="sub small ellipsis">{usedText}</span>
            </div>
          ))
        )}
      </div>
    );
  }

  // 웹 브라우저(또는 아이폰 앱): 마지막 사용 기록
  const last = used ? { name: SOURCE_LABEL[used.source], at: used.at } : seen ? { name: seen.name, at: seen.lastSeen } : null;
  const recent = !!last && now - last.at < IN_USE_MS;
  return (
    <div className="scanner-status" aria-live="polite">
      <div className={`scanner-row ${last ? "" : "warn"}`}>
        <span className={`dot ${recent ? "on" : last ? "idle" : "off"}`} aria-hidden />
        <b className="ellipsis">{last ? last.name : "스캐너 사용 기록 없음"}</b>
        {last && <span className={`chip ${recent ? "green" : "gray"}`}>{recent ? "사용 중" : "대기"}</span>}
        <span className="sub small ellipsis">{last ? `${hm(last.at)} 마지막 사용` : "스캐너로 대기표를 한 번 찍으면 표시돼요"}</span>
      </div>
      <p className="sub small" style={{ margin: 0 }}>
        웹 브라우저에서는 스캐너 연결을 미리 확인할 수 없어요. 매장 앱(안드로이드)에서는 연결·끊김이 바로 보여요.
      </p>
    </div>
  );
}
