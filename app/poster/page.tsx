"use client";
// 매장 입구에 붙이는 접수용 QR 포스터(인쇄용)
import { useEffect, useState } from "react";
import { useDemo } from "@/lib/data.ts";
import { hoursLabel } from "@/lib/queue.ts";
import { QrImage } from "@/components/QrImage.tsx";
import { Loading, Logo } from "@/components/ui.tsx";

export default function PosterPage() {
  const s = useDemo();
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (s) setUrl(`${location.origin}/guest?s=${s.storeId}`);
  }, [s]);
  if (!s || !url) return <Loading />;
  return (
    <main className="poster">
      <div className="poster-sheet">
        <div className="poster-brand">
          <Logo />
          <b>곧차례</b>
        </div>
        <h1>{s.settings.storeName}</h1>
        <p className="poster-lead">줄 서지 마세요!<br />QR로 대기 접수하고 휴대폰으로 기다리세요</p>
        <QrImage value={url} size={300} label={`${s.settings.storeName} 대기 접수 QR`} />
        <ol className="poster-steps">
          <li><b>1</b>휴대폰 카메라로 QR 찍기</li>
          <li><b>2</b>인원·번호 입력하고 접수</li>
          <li><b>3</b>차례가 되면 알림으로 호출</li>
        </ol>
        <p className="poster-foot">접수 시간 {hoursLabel(s.settings)} · 호출 후 {s.settings.responseMinutes}분 안에 입구로 와 주세요</p>
        <p className="poster-url">{url}</p>
      </div>
      <div className="poster-actions">
        <button className="btn primary" onClick={() => window.print()}>인쇄하기</button>
      </div>
    </main>
  );
}
