"use client";
// 손님·직원 화면 알림: 소리(첫 터치 후 재생 가능)·진동·탭 제목 깜빡임·웹 푸시 구독
let ctx: AudioContext | null = null;

/** 브라우저는 사용자가 한 번 누른 뒤에만 소리를 허용 → 첫 터치 때 준비해 둔다 */
export function armAudio() {
  if (typeof window === "undefined") return;
  const on = () => {
    try {
      ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
    } catch {}
  };
  window.addEventListener("pointerdown", on, { once: true, capture: true });
  window.addEventListener("keydown", on, { once: true, capture: true });
}

export function chime(strong = false) {
  if (!ctx) return;
  const notes = strong ? [880, 660, 880, 660] : [660, 880];
  notes.forEach((f, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    const t = ctx!.currentTime + i * 0.22;
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(ctx!.destination);
    o.start(t);
    o.stop(t + 0.21);
  });
}

export function buzz(strong = false) {
  try {
    navigator.vibrate?.(strong ? [400, 150, 400, 150, 400] : [250, 120, 250]);
  } catch {}
}

let flashTimer: ReturnType<typeof setInterval> | undefined;
export function flashTitle(text: string) {
  if (typeof document === "undefined") return;
  clearInterval(flashTimer);
  const base = "곧차례 · 매장 QR 웨이팅";
  let on = false;
  let n = 0;
  flashTimer = setInterval(() => {
    document.title = (on = !on) ? text : base;
    if (++n > 20 || document.visibilityState === "visible") {
      clearInterval(flashTimer);
      document.title = base;
    }
  }, 800);
}

// ---------- 웹 푸시 ----------
export type PushState = "unsupported" | "ios-home" | "denied" | "off" | "on";

export function pushState(): PushState {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone || matchMedia("(display-mode: standalone)").matches;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return ios && !standalone ? "ios-home" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" ? "on" : "off";
}

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** 알림 허용 → 서비스 워커 등록 → 구독 → 서버에 대기표와 연결 */
export async function enablePush(storeId: string, ticket: string) {
  const key = process.env.NEXT_PUBLIC_VAPID_KEY;
  if (!key) throw new Error("알림 설정이 아직 준비되지 않았어요.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("알림을 허용하지 않았어요. 이 화면을 켜 두면 화면으로 알려 드려요.");
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
  const res = await fetch("/api/public/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ storeId, ticket, subscription: sub.toJSON() }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "알림 연결에 실패했어요.");
}
