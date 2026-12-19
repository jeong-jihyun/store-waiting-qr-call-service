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
