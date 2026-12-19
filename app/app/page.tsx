// 매장 직원용 앱 내려받기 안내
import { Logo } from "@/components/ui.tsx";

const APK = "https://github.com/jeong-jihyun/store-waiting-qr-call-service/releases/download/android-latest/nextcall-store.apk";

export const metadata = { title: "곧차례 매장 앱 내려받기" };

export default function AppDownload() {
  return (
    <main className="page">
      <header className="topbar">
        <Logo />
        <div>
          <h1>곧차례 매장 앱</h1>
          <p className="sub small">매장 직원용 · 손님 호출과 스캐너 연결</p>
        </div>
      </header>

      <section className="card stack">
        <h2>안드로이드</h2>
        <p className="sub small">Zebra 스캐너(DS8178 등) 연결, 블루투스 스캐너, 카메라 QR 읽기, 이 휴대폰으로 자동 문자 보내기를 쓸 수 있어요.</p>
        <a className="btn primary block big-btn" href={APK}>
          설치 파일 내려받기 (APK)
        </a>
        <ol className="guide-steps">
          <li>위 버튼으로 설치 파일을 내려받아요.</li>
          <li>다 받으면 알림이나 &apos;내 파일 › 다운로드&apos;에서 파일을 눌러요.</li>
          <li>&apos;출처를 알 수 없는 앱&apos; 안내가 나오면 <b>설정</b>을 눌러 <b>이 출처 허용</b>을 켜고 돌아와 <b>설치</b>를 눌러요.</li>
          <li>앱을 열고 <b>카카오</b> 또는 <b>네이버</b>로 로그인해요. (구글은 앱 안 로그인을 막고 있어 앱에서는 보이지 않아요)</li>
          <li>새 버전이 나오면 같은 버튼으로 다시 받아 설치하면 업데이트돼요.</li>
        </ol>
      </section>

      <section className="card stack">
        <h2>아이폰·아이패드</h2>
        <p className="sub small">아이폰 앱은 준비 중이에요. 그동안은 사파리에서 매장 호출 화면을 열어 쓰면 돼요. 블루투스 스캐너(키보드 방식)도 그대로 써요.</p>
        <a className="btn block" href="/store">
          매장 호출 화면 열기
        </a>
      </section>
    </main>
  );
}
