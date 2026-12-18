"use client";
import Link from "next/link";
import { ReactNode, useEffect, useState } from "react";
import { STATUS_LABEL, STATUS_TONE, Status } from "@/lib/queue.ts";

const P: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  queue: <path d="M4 6h16M4 12h10M4 18h7" />,
  qr: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 20h2M20 14v2" />
    </>
  ),
  records: <path d="M5 20V10M12 20V4M19 20v-7" />,
  settings: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  alert: <path d="M12 3 2 20h20zM12 10v4M12 17v.5" />,
  check: <path d="m5 12 5 5 9-10" />,
  back: <path d="m15 5-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  download: <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8v.5" />
    </>
  ),
  phone: <path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
};

export function Icon({ name }: { name: keyof typeof P | string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {P[name]}
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo" aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function StatusChip({ status }: { status: Status }) {
  return <span className={`chip ${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function ScreenHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="topbar">
      <Link href="/" aria-label="처음 화면">
        <Logo />
      </Link>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 className="ellipsis">{title}</h1>
        {sub && <p className="sub small ellipsis">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

let pushToast: ((m: string) => void) | null = null;
export function toast(m: string) {
  pushToast?.(m);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    pushToast = (m) => {
      setMsg(m);
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2400);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return msg ? (
    <div className="toast" role="status">
      {msg}
    </div>
  ) : null;
}

export function Loading() {
  return <p className="sub" style={{ padding: 24 }}>불러오는 중…</p>;
}

export const hm = (t?: number) =>
  t ? new Date(t).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false }) : "-";
export const mins = (from: number, now: number) => Math.max(0, Math.floor((now - from) / 60000));

/** 동작 실행 + 결과 안내(체험판·서버 모두 같은 방식). 실패하면 사유를 토스트로 보여 주고 false */
export async function attempt(fn: () => unknown, ok?: string): Promise<boolean> {
  try {
    await fn();
    if (ok) toast(ok);
    return true;
  } catch (e) {
    toast((e as Error)?.message || "잠시 후 다시 시도해 주세요.");
    return false;
  }
}
