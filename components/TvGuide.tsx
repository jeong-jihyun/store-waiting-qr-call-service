"use client";
// 매장 직원용 TV 연결 가이드: 이 매장 TV 주소, 기기별 따라 하기, 연결 상태, 문제 해결
import { useState } from "react";
import { deviceOnline, useDemo, useNow } from "@/lib/data.ts";
import { QrImage } from "./QrImage.tsx";
import { Icon, Loading, hm, toast } from "./ui.tsx";

type Way = "smart" | "stick" | "pc";
const WAYS: { key: Way; label: string; sub: string }[] = [
  { key: "smart", label: "스마트 TV", sub: "TV에 들어 있는 인터넷 앱으로" },
  { key: "stick", label: "TV 스틱", sub: "크롬캐스트·파이어 TV·안드로이드 TV 박스" },
  { key: "pc", label: "미니PC", sub: "미니PC·노트북을 HDMI 선으로 연결 (방송 화면도 가능)" },
];

export function TvGuide() {
  const s = useDemo();
  const now = useNow(15000);
  const [way, setWay] = useState<Way>("smart");
  if (!s) return <Loading />;
  const origin = typeof location !== "undefined" ? location.origin : "https://nextcall-waiting.vercel.app";
  const url = `${origin}/display?s=${s.storeId}`;
  const tvs = s.all.devices.filter((d) => d.storeId === s.storeId && d.kind === "TV");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("TV 주소를 복사했어요");
    } catch {
      toast("복사하지 못했어요. 주소를 길게 눌러 복사해 주세요");
    }
  };

  return (
    <div className="stack">
      <section className="card stack">
        <div className="card-title" style={{ marginBottom: 0 }}>
          <h2>이 매장 TV 주소</h2>
        </div>
        <p className="sub small">TV에서 이 주소를 열면 호출 번호와 대기순 자막이 나와요. 앱 설치·로그인은 필요 없어요.</p>
        <div className="tv-url num">{url}</div>
        <div className="big-actions" style={{ marginTop: 0 }}>
          <button className="btn primary big-btn" onClick={copy}>
            주소 복사
          </button>
          <a className="btn big-btn" href={url} target="_blank" rel="noreferrer">
            미리 보기
          </a>
        </div>
        <div style={{ display: "grid", justifyItems: "center", gap: 6 }}>
          <QrImage value={url} size={160} label="이 매장 TV 주소 QR" />
          <span className="sub small">TV 스틱·태블릿 카메라로 찍으면 주소가 바로 열려요</span>
        </div>
      </section>

      <section className="card stack">
        <div className="card-title" style={{ marginBottom: 0 }}>
          <h2>TV 연결 상태</h2>
        </div>
        {tvs.length === 0 ? (
          <p className="sub small">아직 연결된 TV가 없어요. 아래 방법으로 TV에서 주소를 열면 여기에 &apos;연결됨&apos;으로 표시돼요.</p>
        ) : (
          <div className="list">
            {tvs.map((d) => {
              const on = deviceOnline(d, now);
              return (
                <div key={d.id} className="row">
                  <span className={`dot ${on ? "on" : "off"}`} />
                  <div className="body">
                    <div className="title ellipsis">{d.name}</div>
                    <div className="sub small">{on ? "연결됨" : `끊김 · 마지막 연결 ${hm(d.lastSeen)}`}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card stack">
        <div className="card-title" style={{ marginBottom: 0 }}>
          <h2>TV에 띄우는 방법</h2>
        </div>
        <div className="seg seg-fit" role="tablist" aria-label="TV 종류">
          {WAYS.map((w) => (
            <button key={w.key} role="tab" aria-selected={way === w.key} className={way === w.key ? "on" : ""} onClick={() => setWay(w.key)}>
              {w.label}
            </button>
          ))}
        </div>
        <p className="sub small">{WAYS.find((w) => w.key === way)!.sub}</p>
        <ol className="guide-steps">
          {way === "smart" && (
            <>
              <li>TV 리모컨의 <b>홈</b> 버튼을 눌러요.</li>
              <li>앱 목록에서 <b>인터넷</b> 또는 <b>웹 브라우저</b> 앱을 열어요. (TV 회사마다 이름이 조금 달라요)</li>
              <li>주소창을 눌러 위의 <b>이 매장 TV 주소</b>를 그대로 입력해요.</li>
              <li>화면이 열리면 <b>즐겨찾기(북마크)</b>에 추가해 두세요. 다음부터는 즐겨찾기에서 바로 열 수 있어요.</li>
              <li>브라우저 메뉴에서 <b>전체 화면</b>을 켜면 주소창 없이 깔끔하게 보여요.</li>
            </>
          )}
          {way === "stick" && (
            <>
              <li>TV 스틱·박스의 앱 스토어에서 <b>브라우저 앱</b>을 설치해요. (예: 크롬, 기본 인터넷 앱)</li>
              <li>브라우저를 열고 위의 <b>이 매장 TV 주소</b>를 입력해요. 카메라가 있는 기기라면 QR을 찍어도 돼요.</li>
              <li>즐겨찾기에 추가하고 <b>전체 화면</b>으로 바꿔요.</li>
              <li>영상(MP4·유튜브)을 틀 계획이면 이 방법이나 미니PC 방법이 스마트 TV 기본 브라우저보다 안정적이에요.</li>
            </>
          )}
          {way === "pc" && (
            <>
              <li>미니PC·노트북을 <b>HDMI 선</b>으로 TV에 연결하고, TV 입력을 그 HDMI로 바꿔요.</li>
              <li><b>크롬</b>을 열고 위의 <b>이 매장 TV 주소</b>를 입력해요.</li>
              <li>키보드 <b>F11</b>을 눌러 전체 화면으로 바꿔요. (맥은 <b>Ctrl+Cmd+F</b>)</li>
              <li>컴퓨터 설정에서 <b>절전·화면 꺼짐을 &apos;안 함&apos;</b>으로 바꿔요.</li>
              <li>셋톱박스 방송을 같이 틀려면 관리자 화면 <b>TV 화면</b> 탭에서 &apos;TV 방송&apos;을 고르고, TV 화면에 뜨는 <b>방송 장치 고르기</b>를 눌러 캡처 장치를 선택해요.</li>
            </>
          )}
        </ol>
      </section>

      <section className="card stack">
        <div className="card-title" style={{ marginBottom: 0 }}>
          <h2>꼭 해 둘 설정</h2>
        </div>
        <ul className="guide-steps">
          <li>TV 설정에서 <b>자동 꺼짐·절전 모드·화면 보호기</b>를 꺼 주세요. 켜져 있으면 손님이 호출 번호를 못 봐요.</li>
          <li>TV를 매장 와이파이에 연결해 두세요. 인터넷이 끊기면 번호가 바뀌지 않아요.</li>
          <li>영상·사진·유튜브는 관리자 화면 <b>TV 화면</b> 탭에서 정해요. 무엇을 틀어도 아래 대기 자막은 계속 나와요.</li>
        </ul>
      </section>

      <section className="card stack">
        <div className="card-title" style={{ marginBottom: 0 }}>
          <h2>문제가 생기면</h2>
        </div>
        <dl className="guide-faq">
          <dt>번호가 안 바뀌어요</dt>
          <dd>위 &apos;TV 연결 상태&apos;가 끊김이면 TV 와이파이를 확인하고 브라우저를 새로 고침해 주세요.</dd>
          <dt>&apos;불러오는 중&apos;만 보여요</dt>
          <dd>주소를 끝까지 정확히 입력했는지 확인해 주세요. 오래된 스마트 TV 브라우저라면 TV 스틱이나 미니PC 방법을 써 주세요.</dd>
          <dt>영상이 안 나와요</dt>
          <dd>TV 기본 브라우저는 영상 자동 재생을 막는 경우가 있어요. TV 스틱·미니PC 방법을 권해요. 대기 번호·자막은 영상과 상관없이 나와요.</dd>
          <dt>화면이 꺼졌어요</dt>
          <dd>TV·컴퓨터의 절전 설정을 꺼 주세요.</dd>
        </dl>
        <a href="/admin" className="btn block">
          <Icon name="settings" />
          관리자 화면에서 TV에 틀 영상 정하기
        </a>
      </section>
    </div>
  );
}
