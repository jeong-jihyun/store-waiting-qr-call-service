import Link from "next/link";
import { Icon, Logo } from "@/components/ui.tsx";

const ROLES = [
  { href: "/guest", icon: "phone", title: "고객 화면", desc: "QR로 들어와 대기 접수 · 내 번호 확인" },
  { href: "/store", icon: "queue", title: "매장 호출 화면", desc: "직원용 · 다음 손님 호출과 입장 처리" },
  { href: "/display", icon: "records", title: "매장 TV 화면", desc: "벽에 띄워 두는 호출 번호 안내" },
  { href: "/admin", icon: "settings", title: "관리자 화면", desc: "접수 열기·QR · 대기 규칙 · 오늘 기록" },
];

export default function Start() {
  return (
    <main className="page">
      <header className="topbar">
        <Logo />
        <div style={{ flex: 1 }}>
          <h1>곧차례</h1>
          <p className="sub small">줄 서지 않고 차례를 기다리는 매장 QR 웨이팅</p>
        </div>
      </header>
      <div className="roles">
        {ROLES.map((r) => (
          <Link key={r.href} href={r.href} className="card role" target={r.href === "/display" ? "_blank" : undefined}>
            <span className="ic">
              <Icon name={r.icon} />
            </span>
            <span style={{ minWidth: 0 }}>
              <b>{r.title}</b>
              <span className="sub small">{r.desc}</span>
            </span>
          </Link>
        ))}
      </div>
      <Link href="/app" className="btn block" style={{ marginTop: 12 }}>
        매장 직원용 앱 내려받기
      </Link>
      <p className="demo-bar" style={{ marginTop: 20 }}>
        {process.env.NEXT_PUBLIC_DATA_MODE === "live"
          ? "손님은 매장 입구 QR로 들어와요. 직원·관리자 화면은 구글 로그인 후 쓸 수 있어요."
          : "체험판이에요. 예시 데이터이며, 같은 브라우저에서 화면끼리 바로 연동돼요."}
      </p>
    </main>
  );
}
