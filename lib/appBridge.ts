"use client";
// 곧차례 매장 앱(리액트 네이티브) 안에서 열렸을 때 앱과 주고받는 연결
// 앱 → 웹: window.onScanReceived(data, "ZEBRA"), window.onAppMessage({type, ...})
// 웹 → 앱: window.ReactNativeWebView.postMessage(JSON)
declare global {
  interface Window {
    __NEXTCALL_APP__?: { platform: string; sms: boolean };
    ReactNativeWebView?: { postMessage: (s: string) => void };
    onAppMessage?: (m: AppMessage) => void;
  }
}
export type AppMessage = { type: string; granted?: boolean; key?: string; ok?: boolean; error?: string; reason?: string };

export function appInfo() {
  if (typeof window === "undefined") return null;
  if (window.__NEXTCALL_APP__) return window.__NEXTCALL_APP__;
  if (/NextcallStoreApp/.test(navigator.userAgent)) return { platform: /android/i.test(navigator.userAgent) ? "android" : "ios", sms: /android/i.test(navigator.userAgent) };
  return null;
}
export const inApp = () => !!appInfo();

const listeners = new Set<(m: AppMessage) => void>();
if (typeof window !== "undefined") window.onAppMessage = (m) => listeners.forEach((f) => f(m));
export function onAppMessage(f: (m: AppMessage) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export function postToApp(msg: object) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(msg));
}
/** 앱에 문자 보내기 권한을 요청하고 결과를 기다림 */
export function askSmsPermission(): Promise<boolean> {
  return new Promise((res) => {
    const off = onAppMessage((m) => {
      if (m.type !== "smsPermission") return;
      off();
      res(!!m.granted);
    });
    postToApp({ type: "smsPermission" });
    setTimeout(() => (off(), res(false)), 60000);
  });
}

// ---------- 스캐너 연결 상태(안드로이드 앱만 알 수 있음) ----------
export type AppDevices = { scanners: { id: number; name: string; vendorId: number; productId: number }[]; dataWedge: boolean; unsupported?: boolean };
declare global {
  interface Window {
    __NEXTCALL_DEVICES__?: AppDevices;
    onAppDevices?: (d: AppDevices) => void;
  }
}
const deviceListeners = new Set<(d: AppDevices) => void>();
if (typeof window !== "undefined") window.onAppDevices = (d) => deviceListeners.forEach((f) => f(d));
export function watchAppDevices(f: (d: AppDevices) => void) {
  deviceListeners.add(f);
  if (window.__NEXTCALL_DEVICES__) f(window.__NEXTCALL_DEVICES__);
  else postToApp({ type: "devices" });
  return () => {
    deviceListeners.delete(f);
  };
}
/** 장치 이름 → 알아보기 쉬운 이름 */
export function scannerLabel(name: string) {
  if (/SM530|HANIS/i.test(name)) return "HANIS SM530";
  if (/DS8178|DS81|DS2278|Zebra|Symbol/i.test(name)) return name.match(/DS\d{4}/i)?.[0] ? `Zebra ${name.match(/DS\d{4}/i)![0].toUpperCase()}` : "Zebra 스캐너";
  return name || "블루투스 스캐너";
}
