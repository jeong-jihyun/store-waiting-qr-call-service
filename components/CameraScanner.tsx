"use client";
// 카메라 QR 읽기(html5-qrcode)
// - 뒷면 카메라를 고해상도 + 연속 자동 초점으로 요청(기본값은 저해상도·초점 고정이라 흐릿하게 나오는 기기가 많음)
// - 화면을 누르면 그 자리에 초점을 다시 맞춤(지원 기기), 확대·플래시 조절(지원 기기)
// - 그래도 안 읽히면 '사진 찍어 읽기'(휴대폰 카메라 앱의 자동 초점으로 찍은 사진에서 읽음)
// - 갤럭시탭 등에서 카메라가 검은 화면으로 열리는 경우를 대비해 시작 실패 시 한 번 더 시도
import { useEffect, useRef, useState } from "react";

const READER_ID = "nc-qr-reader";
const FILE_READER_ID = "nc-qr-file";

type Caps = MediaTrackCapabilities & { focusMode?: string[]; zoom?: { min: number; max: number; step?: number }; torch?: boolean; pointsOfInterest?: unknown };
// 브라우저 표준 타입에 아직 없는 카메라 설정(초점·확대·플래시)
type ExtConstraints = MediaTrackConstraints & { advanced?: Record<string, unknown>[] };

export function CameraScanner({ onScan, onError }: { onScan: (text: string) => void; onError: (msg: string) => void }) {
  const [msg, setMsg] = useState("카메라를 켜는 중…");
  const [caps, setCaps] = useState<Caps | null>(null);
  const [zoom, setZoom] = useState(1);
  const [torch, setTorch] = useState(false);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const [reading, setReading] = useState(false);
  const cb = useRef({ onScan, onError });
  cb.current = { onScan, onError };
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const apply = async (adv: Record<string, unknown>) => {
    try {
      await scannerRef.current?.applyVideoConstraints({ advanced: [adv] } as ExtConstraints);
    } catch {}
  };

  useEffect(() => {
    let stopped = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    (async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      if (stopped) return;
      scanner = new Html5Qrcode(READER_ID, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
        // 휴대폰에 내장된 바코드 인식기가 있으면 사용(더 빠르고 흐릿한 화면에서도 잘 읽음)
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      scannerRef.current = scanner;
      const video: ExtConstraints = {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        advanced: [{ focusMode: "continuous" }],
      };
      const start = () =>
        scanner!.start(
          { facingMode: "environment" },
          { fps: 15, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.75), height: Math.floor(Math.min(w, h) * 0.75) }), videoConstraints: video, disableFlip: true },
          (text) => cb.current.onScan(text),
          () => {},
        );
      for (let i = 0; i < 2 && !stopped; i++) {
        try {
          await start();
          let c: Caps | null = null;
          try {
            c = scanner.getRunningTrackCapabilities() as Caps;
          } catch {}
          setCaps(c);
          if (c?.focusMode?.includes("continuous")) await apply({ focusMode: "continuous" });
          setMsg("QR에서 20~30cm 떨어뜨려 네모 안에 맞춰 주세요");
          return;
        } catch (e) {
          if (i === 1) {
            const text = String((e as Error)?.message ?? e);
            const denied = /Permission|NotAllowed/i.test(text);
            setMsg(denied ? "카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용해 주세요." : "카메라를 열지 못했어요. 아래 '사진 찍어 읽기'를 써 주세요.");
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

  // 화면을 누른 곳에 초점 맞추기(지원 기기), 잠시 뒤 연속 초점으로 돌아감
  const tapFocus = async (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    setRing({ x: x * 100, y: y * 100 });
    setTimeout(() => setRing(null), 900);
    const modes = caps?.focusMode ?? [];
    if (caps?.pointsOfInterest !== undefined) await apply({ pointsOfInterest: [{ x, y }] });
    if (modes.includes("single-shot")) await apply({ focusMode: "single-shot" });
    else if (modes.includes("continuous")) {
      // 다시 걸어 주면 초점을 새로 잡는 기기가 많음
      await apply({ focusMode: "manual" });
      await apply({ focusMode: "continuous" });
    }
    if (modes.includes("continuous")) setTimeout(() => apply({ focusMode: "continuous" }), 1500);
  };

  // 사진으로 읽기: 휴대폰 카메라 앱이 초점을 맞춰 찍은 사진에서 QR 을 찾음
  const readPhoto = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const reader = new Html5Qrcode(FILE_READER_ID, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
      const text = await reader.scanFile(f, false);
      cb.current.onScan(text);
    } catch {
      setMsg("사진에서 QR을 찾지 못했어요. QR이 화면 가운데에 크게 나오게 다시 찍어 주세요.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const z = caps?.zoom;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="cam-wrap" onClick={tapFocus} role="button" aria-label="눌러서 초점 맞추기">
        <div id={READER_ID} className="cam-box" />
        {ring && <span className="focus-ring" style={{ left: `${ring.x}%`, top: `${ring.y}%` }} aria-hidden />}
      </div>
      <p className="sub small" style={{ textAlign: "center", margin: 0 }}>
        {msg}
        {caps && " · 흐리면 화면을 눌러 초점을 맞춰요"}
      </p>
      {(z || caps?.torch) && (
        <div className="cam-tools">
          {z && z.max > z.min && (
            <label className="cam-zoom">
              <span className="sub small">확대</span>
              <input
                type="range"
                min={z.min}
                max={Math.min(z.max, 5)}
                step={z.step || 0.1}
                value={zoom}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setZoom(v);
                  apply({ zoom: v });
                }}
              />
              <span className="num small">{zoom.toFixed(1)}x</span>
            </label>
          )}
          {caps?.torch && (
            <button
              type="button"
              className={`btn sm ${torch ? "primary" : ""}`}
              onClick={() => {
                setTorch(!torch);
                apply({ torch: !torch });
              }}
            >
              플래시 {torch ? "끄기" : "켜기"}
            </button>
          )}
        </div>
      )}
      <button type="button" className="btn block" disabled={reading} onClick={() => fileRef.current?.click()}>
        {reading ? "사진에서 읽는 중…" : "그래도 안 읽히면: 사진 찍어 읽기"}
      </button>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => readPhoto(e.target.files?.[0])} />
      <div id={FILE_READER_ID} hidden />
    </div>
  );
}
