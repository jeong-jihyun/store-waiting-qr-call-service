"use client";
// 직원 화면 입구: 실서비스에서는 로그인 → (매장이 없으면) 매장 만들기 또는 초대 코드 입력
import { ReactNode, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { inApp } from "@/lib/appBridge.ts";
import { LIVE, addStore, joinByCode, selectStore } from "@/lib/data.ts";
import { getAuthError, logout, signInGoogle, useAuth, useStaffState, useStoresLoaded } from "@/lib/live.ts";
import { Loading, Logo, attempt, toast } from "./ui.tsx";

export function StaffGate({ children }: { children: ReactNode }) {
  if (!LIVE) return <>{children}</>;
  return <LiveGate>{children}</LiveGate>;
}

function LiveGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const staff = useStaffState();
  const loaded = useStoresLoaded();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const path = usePathname() || "/store";
  const [providers, setProviders] = useState({ kakao: false, naver: false });
  const [app, setApp] = useState(false);
  useEffect(() => setApp(inApp()), []);
  useEffect(() => {
    fetch("/api/auth/providers")
      .then((r) => r.json())
      .then(setProviders)
      .catch(() => {});
  }, []);

  if (!auth.ready) return <Loading />;
  if (!auth.user)
    return (
      <main className="page">
        <header className="topbar">
          <Logo />
          <div style={{ flex: 1 }}>
            <h1>직원 로그인</h1>
            <p className="sub small">매장 호출·관리자 화면은 로그인한 직원만 쓸 수 있어요</p>
          </div>
        </header>
        <section className="card stack">
          {providers.kakao && (
            <a className="btn block login-kakao" href={`/api/auth/kakao?next=${encodeURIComponent(path)}`}>
              카카오로 로그인
            </a>
          )}
          {providers.naver && (
            <a className="btn block login-naver" href={`/api/auth/naver?next=${encodeURIComponent(path)}`}>
              네이버로 로그인
            </a>
          )}
          {/* 구글은 앱 안 웹 화면(WebView) 로그인을 막아서 매장 앱에서는 카카오·네이버만 보여 줌 */}
          {!app && (
            <button className="btn block" onClick={() => attempt(signInGoogle)}>
              Google 계정으로 로그인
            </button>
          )}
          {getAuthError() && <p className="err">{getAuthError()}</p>}
          <p className="sub small">처음 로그인한 방식으로 계속 로그인해 주세요. 방식마다 다른 계정이라, 다른 방식으로 들어오면 매장 초대 코드가 다시 필요해요.</p>
        </section>
      </main>
    );
  if (!loaded || (staff === null && loaded)) return <Loading />;
  const foot = (
    <p className="sub small" style={{ textAlign: "center", padding: "8px 16px 24px" }}>
      {auth.user.email || auth.user.displayName} · <button className="btn ghost sm" onClick={() => logout()}>로그아웃</button>
    </p>
  );
  if (!staff || !staff.stores.length)
    return (
      <main className="page">
        <header className="topbar">
          <Logo />
          <div style={{ flex: 1 }}>
            <h1>매장 연결</h1>
            <p className="sub small">아직 연결된 매장이 없어요</p>
          </div>
        </header>
        <div className="stack">
          <section className="card stack">
            <h2 style={{ fontSize: 16 }}>초대 코드로 합류(직원)</h2>
            <input className="input num" placeholder="관리자에게 받은 6자리 코드" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="초대 코드" />
            <button
              className="btn primary block"
              disabled={busy || code.length !== 6}
              onClick={async () => {
                setBusy(true);
                await attempt(async () => selectStore(String((await joinByCode(code)).storeId)), "매장에 연결됐어요");
                setBusy(false);
              }}
            >
              합류하기
            </button>
          </section>
          <section className="card stack">
            <h2 style={{ fontSize: 16 }}>새 매장 만들기(사장님)</h2>
            <input className="input" placeholder="매장 이름" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} aria-label="매장 이름" />
            <button
              className="btn block"
              disabled={busy}
              onClick={async () => {
                if (!name.trim()) return toast("매장 이름을 입력해 주세요");
                setBusy(true);
                await attempt(async () => selectStore(await addStore(name)), "매장을 만들었어요. 관리자 화면에서 접수를 열어 주세요");
                setBusy(false);
              }}
            >
              매장 만들기
            </button>
          </section>
        </div>
        {foot}
      </main>
    );
  return (
    <>
      {children}
      {foot}
    </>
  );
}
