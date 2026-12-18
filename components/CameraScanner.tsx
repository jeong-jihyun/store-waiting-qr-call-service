"use client";
// 카메라 QR 읽기(html5-qrcode). 갤럭시탭 등에서 카메라가 검은 화면으로 열리는 경우를 대비해
// 시작 실패 시 잠시 뒤 한 번 더 시도한다(qr-android-web 갤럭시탭 가이드 방식).
import { useEffect, useRef, useState } from "react";

const READER_ID = "nc-qr-reader";

export function CameraScanner({ onScan, onError }: { onScan: (text: string) => void; onError: (msg: string) => void }) {
  const [msg, setMsg] = useState("카메라를 켜는 중…");
  const cb = useRef({ onScan, onError });
  cb.current = { onScan, onError };

  useEffect(() => {
    let stopped = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    (async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      if (stopped) return;
      scanner = new Html5Qrcode(READER_ID, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      const start = () =>
        scanner!.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: (w, h) => ({ width: Math.min(w, h) * 0.7, height: Math.min(w, h) * 0.7 }) },
          (text) => cb.current.onScan(text),
          () => {}
        );
      for (let i = 0; i < 2 && !stopped; i++) {
        try {
          await start();
          setMsg("QR을 네모 안에 맞춰 주세요");
          return;
        } catch (e) {
          if (i === 1) {
            const text = String((e as Error)?.message ?? e);
            const denied = /Permission|NotAllowed/i.test(text);
            setMsg(denied ? "카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용해 주세요." : "카메라를 열지 못했어요. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요.");
            cb.current.onError(`카메라 시작 실패: ${denied ? "권한 거부" : text.slice(0, 80)}`);
          } else await new Promise((r) => setTimeout(r, 800));
        }
      }
    })();
    return () => {
      stopped = true;
      if (scanner?.isScanning) scanner.stop().catch(() => {});
    };
  }, []);

  return (
    <div>
      <div id={READER_ID} className="cam-box" />
      <p className="sub small" style={{ marginTop: 8, textAlign: "center" }}>
        {msg}
      </p>
    </div>
  );
}
