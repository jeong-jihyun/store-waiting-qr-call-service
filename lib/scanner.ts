"use client";
// 스캐너 입력 통합 — qr-android-web '스캐너_소스변경_적용가이드_v2' 구조를 웹 쪽에서 받는다.
//  1) Android 앱(WebView): 네이티브가 HANIS-SM530(HID)·Zebra(DataWedge/EMDK) 입력을 모아
//     window.onScanReceived(data) 를 호출 → 그대로 받음
//  2) 브라우저에 블루투스/USB 키보드 모드로 붙은 스캐너(HANIS-SM530, Zebra DS8178 HID):
//     아주 빠른 연속 키 입력 + Enter 를 한 번의 스캔으로 묶음(한글 자판 상태여도 키 위치로 복원)
//  3) 카메라: components/CameraScanner.tsx
import { useEffect, useRef } from "react";

export type ScanSource = "APP" | "HID" | "CAMERA" | "MANUAL";
export const SOURCE_LABEL: Record<ScanSource, string> = {
  APP: "앱 스캐너",
  HID: "핸드 스캐너",
  CAMERA: "카메라",
  MANUAL: "직접 입력",
};

declare global {
  interface Window {
    onScanReceived?: (data: string, source?: string) => void;
    NextcallBridge?: { scannerStatus?: (json: string) => void };
  }
}

// 스캐너 판정: 블루투스 HOG(HID over GATT, 예: HANIS-SM530)는 글자 간격이 고르지 않을 수 있어 넉넉하게 본다
const MAX_GAP_MS = 150; // 한 글자 사이 최대 간격(이보다 길면 새로 시작)
const AVG_GAP_MS = 70; // 평균 간격이 이 이하일 때만 스캔으로 인정(사람 손 입력은 보통 120ms 이상)
const IDLE_END_MS = 200; // Enter 를 안 보내는 스캐너 설정 대비
const MIN_LEN = 6;

function keyToChar(e: KeyboardEvent): string | null {
  if (e.key.length === 1 && e.key.charCodeAt(0) < 128) return e.key;
  // 한글 자판(IME) 상태: e.key 가 한글이나 'Process' 로 옴 → 물리 키 위치로 복원
  const c = e.code;
  if (c.startsWith("Key")) {
    const ch = c.slice(3);
    return e.shiftKey ? ch.toUpperCase() : ch.toLowerCase();
  }
  if (c.startsWith("Digit")) return c.slice(5);
  return null;
}

function editable(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.dataset?.scanTarget === "true") return false; // 직접 입력칸은 스캐너 입력도 허용
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export function useScanner(onScan: (data: string, source: ScanSource, detail?: string) => void, enabled = true) {
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => {
    if (!enabled) return;
    let buf = "";
    let last = 0;
    let first = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let lastData = "";
    let lastAt = 0;

    const emit = (data: string, source: ScanSource, detail?: string) => {
      const v = data.trim();
      const now = Date.now();
      if (!v) return;
      if (v === lastData && now - lastAt < 800) return; // 같은 코드 연속 중복 무시
      lastData = v;
      lastAt = now;
      cb.current(v, source, detail);
    };
    const flush = () => {
      const avg = buf.length > 1 ? (last - first) / (buf.length - 1) : Infinity;
      if (buf.length >= MIN_LEN && avg <= AVG_GAP_MS) emit(buf, "HID");
      buf = "";
    };
    const onKey = (e: KeyboardEvent) => {
      if (editable(e.target)) return;
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (e.key === "Enter" || e.key === "Tab") {
        if (buf) {
          e.preventDefault();
          clearTimeout(idle);
          flush();
        }
        return;
      }
      const ch = keyToChar(e);
      if (ch === null) return;
      if (buf && gap > MAX_GAP_MS) buf = "";
      if (!buf) first = now;
      buf += ch;
      clearTimeout(idle);
      idle = setTimeout(flush, IDLE_END_MS);
    };
    window.addEventListener("keydown", onKey, true);
    window.onScanReceived = (data: string, source?: string) => emit(String(data), "APP", source);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      clearTimeout(idle);
      delete window.onScanReceived;
    };
  }, [enabled]);
}
