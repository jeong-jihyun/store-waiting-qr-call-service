"use client";
// 카카오·네이버 로그인 후 돌아오는 곳: 맞춤 토큰으로 Firebase 로그인 → 원래 화면으로
import { useEffect, useState } from "react";
import { signInWithToken } from "@/lib/live.ts";
import { Logo } from "@/components/ui.tsx";

export default function AuthDone() {
  const [msg, setMsg] = useState("로그인하는 중…");
  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", "/auth/done"); // 주소창에서 토큰 지우기
    const e = h.get("e");
    const t = h.get("t");
    const next = h.get("n") || "/store";
    if (e || !t) return setMsg(e || "로그인 정보를 찾지 못했어요. 다시 시도해 주세요.");
    signInWithToken(t)
      .then(() => location.replace(next.startsWith("/") ? next : "/store"))
      .catch(() => setMsg("로그인에 실패했어요. 다시 시도해 주세요."));
  }, []);
  return (
    <main className="page">
      <header className="topbar">
        <Logo />
        <h1>곧차례</h1>
      </header>
      <section className="card stack">
        <p>{msg}</p>
        {msg !== "로그인하는 중…" && (
          <a className="btn primary block" href="/store">
            로그인 화면으로
          </a>
        )}
      </section>
    </main>
  );
}
