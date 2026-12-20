"use client";
// 카메라 QR 읽기(html5-qrcode).
// - 갤럭시탭 등에서 카메라가 검은 화면으로 열리는 경우를 대비해 시작 실패·검은 화면이면
//   잠시 뒤 예전 방식(후면 카메라만 지정)으로 한 번 더 시도한다(qr-android-web 갤럭시탭 가이드 방식).
// - 흐릿함 대책: 후면 카메라를 HD(1280x720)로 요청, 연속 자동초점 켜기, 자동초점이 없는 렌즈(광각 등)가
//   잡히면 다른 후면 렌즈로 바꿔 보고 고른 렌즈를 기억, 화면을 누르면 그 자리에 초점 다시 맞추기,
//   지원 기기에서 2배 확대·손전등 버튼. 기능이 없는 기기에서는 조용히 건너뛴다.
import { useEffect, useRef, useState } from "react";
import type { Html5Qrcode as Html5QrcodeType } from "html5-qrcode";

const READER_ID = "nc-qr-reader";
const CAM_KEY = "nc-qr-camera"; // 고른 후면 렌즈를 기억(다음에 바로 그 렌즈로 연다)

// 브라우저 표준 타입에 아직 없는 카메라 기능(크롬 안드로이드·웹뷰 지원)
type Caps = MediaTrackCapabilities & {
  focusMode?: string[];
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
};
type Point = { x: number; y: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const advanced = (c: Record<string, unknown>) => ({ advanced: [c] }) as unknown as MediaTrackConstraints;
const hasAF = (c: Caps) => (c.focusMode ?? []).includes("continuous");

function readSaved() {
  try {
    return localStorage.getItem(CAM_KEY) || "";
  } catch {
    return ""; // 저장소를 못 쓰는 환경이면 기억 없이 진행
  }
}
function save(id: string) {
  try {
    if (id) localStorage.setItem(CAM_KEY, id);
    else localStorage.removeItem(CAM_KEY);
  } catch {
    // 저장 실패해도 스캔에는 영향 없음
  }
}

// 후면 카메라 후보(안드로이드는 "camera2 0, facing back" 처럼 번호가 낮을수록 보통 주 카메라)
async function backCameraIds(): Promise<string[]> {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && d.deviceId);
  const back = list.filter((d) => /back|rear|environment|후면|뒤/i.test(d.label));
  const num = (l: string) => Number(/camera2?\s*(\d+)/i.exec(l)?.[1] ?? 99);
  return back.sort((a, b) => num(a.label) - num(b.label)).map((d) => d.deviceId);
}

export function CameraScanner({ onScan, onError }: { onScan: (text: string) => void; onError: (msg: string) => void }) {
  const [msg, setMsg] = useState("카메라를 켜는 중…");
  const [caps, setCaps] = useState<{ zoom?: { min: number; max: number }; torch: boolean; focus: boolean } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [ring, setRing] = useState<{ x: number; y: number; key: number } | null>(null);
  const cb = useRef({ onScan, onError });
  cb.current = { onScan, onError };
  const scannerRef = useRef<Html5QrcodeType | null>(null);
  const capsRef = useRef<Caps>({});
  const refocusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // 초점 다시 맞추기: 누른 자리(0~1)를 기준으로 한 번 초점을 잡고, 잠시 뒤 연속 자동초점으로 돌아간다
  const focusAt = async (p: Point) => {
    const sc = scannerRef.current;
    const modes = capsRef.current.focusMode ?? [];
    if (!sc?.isScanning || modes.length === 0) return;
    const poi = [{ x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }];
    const backToContinuous = () => (modes.includes("continuous") && sc.isScanning ? sc.applyVideoConstraints(advanced({ focusMode: "continuous" })).catch(() => undefined) : undefined);
    try {
      if (modes.includes("single-shot")) {
        await sc.applyVideoConstraints(advanced({ focusMode: "single-shot", pointsOfInterest: poi }));
        clearTimeout(refocusTimer.current);
        refocusTimer.current = setTimeout(backToContinuous, 2500);
      } else if (modes.includes("continuous")) {
        // 다른 모드로 잠깐 바꿨다가 다시 켜면 대부분 기기가 초점을 새로 잡는다
        if (modes.includes("manual")) await sc.applyVideoConstraints(advanced({ focusMode: "manual" })).catch(() => undefined);
        await sc.applyVideoConstraints(advanced({ focusMode: "continuous", pointsOfInterest: poi }));
      }
    } catch {
      // 초점 지점 지정을 지원하지 않는 기기: 연속 자동초점만 다시 켠다
      await backToContinuous();
    }
  };

  useEffect(() => {
    let stopped = false;
    let done = false; // 한 번 읽으면 끝(창이 닫히기 전 같은 QR이 여러 번 들어오는 것 방지)
    let scanner: Html5QrcodeType | null = null;
    const readerVideo = () => document.querySelector<HTMLVideoElement>(`#${READER_ID} video`);
    const onDecoded = (text: string) => {
      if (done || stopped) return;
      done = true;
      cb.current.onScan(text);
    };
    const stopNow = async () => {
      if (scanner?.isScanning) await scanner.stop().catch(() => undefined);
    };
    // 영상이 실제로 들어오는지(검은 화면 아님) 최대 2초 확인
    const hasPicture = async () => {
      for (let i = 0; i < 20 && !stopped; i++) {
        const v = readerVideo();
        if (v && v.videoWidth > 0) return true;
        await sleep(100);
      }
      return stopped;
    };

    (async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      if (stopped) return;
      scanner = new Html5Qrcode(READER_ID, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      scannerRef.current = scanner;
      const config = {
        fps: 10,
        qrbox: (w: number, h: number) => ({ width: Math.floor(Math.min(w, h) * 0.7), height: Math.floor(Math.min(w, h) * 0.7) }),
        disableFlip: true, // 후면 카메라는 좌우 반전이 없어서 반전 검사는 생략(인식이 빨라짐)
      };
      const hd = (deviceId?: string): MediaTrackConstraints => ({
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
        width: { ideal: 1280 },
        height: { ideal: 720 },
      });
      // 시작 + 검은 화면 확인. 실패하면 예외. constraints 가 null 이면 예전 방식(후면만 지정)
      const open = async (constraints: MediaTrackConstraints | null) => {
        await stopNow();
        const cfg = constraints ? { ...config, videoConstraints: constraints } : config;
        await scanner!.start({ facingMode: "environment" }, cfg, onDecoded, () => undefined);
        if (!(await hasPicture())) throw new Error("검은 화면(영상 없음)");
      };
      const capsNow = (): Caps => {
        try {
          return scanner!.getRunningTrackCapabilities() as Caps;
        } catch {
          return {}; // 기능 정보를 못 주는 브라우저
        }
      };
      const currentId = () => {
        try {
          return scanner!.getRunningTrackSettings().deviceId ?? "";
        } catch {
          return "";
        }
      };

      // 1) HD + (기억한 렌즈 또는 후면) → 2) 예전 방식(후면만 지정)
      const saved = readSaved();
      let opened = false;
      let lastErr: unknown = null;
      for (const c of [hd(saved || undefined), null]) {
        if (stopped) break;
        try {
          await open(c);
          opened = true;
          break;
        } catch (e) {
          lastErr = e;
          if (c && saved) save(""); // 기억한 렌즈가 없어졌거나 안 열리면 잊는다
          await sleep(800);
        }
      }
      if (stopped) return stopNow();
      if (!opened) {
        const text = String((lastErr as Error)?.message ?? lastErr);
        const denied = /Permission|NotAllowed/i.test(text);
        setMsg(denied ? "카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용해 주세요." : "카메라를 열지 못했어요. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요.");
        cb.current.onError(`카메라 시작 실패: ${denied ? "권한 거부" : text.slice(0, 80)}`);
        return;
      }

      // 3) 자동초점이 없는 렌즈(광각 등)가 열렸으면 다른 후면 렌즈를 차례로 시도(기억한 렌즈가 있으면 생략)
      let c = capsNow();
      if (!saved && !hasAF(c) && !done) {
        const first = currentId();
        let ids: string[] = [];
        try {
          ids = (await backCameraIds()).filter((id) => id !== first).slice(0, 2);
        } catch {
          ids = []; // 카메라 목록을 못 읽는 환경이면 지금 렌즈 그대로 사용
        }
        let found = "";
        for (const id of ids) {
          if (stopped || done) return stopNow();
          try {
            setMsg("초점이 되는 카메라를 찾는 중…");
            await open(hd(id));
            if (hasAF(capsNow())) {
              found = id;
              break;
            }
          } catch {
            await sleep(300); // 이 렌즈는 안 열림 → 다음 후보
          }
        }
        if (stopped || done) return stopNow();
        if (!found && ids.length > 0) {
          // 모두 자동초점이 없으면 처음 렌즈로 되돌림(실패하면 예전 방식)
          try {
            await open(first ? hd(first) : hd());
          } catch {
            await open(null).catch(() => undefined);
          }
        }
        save(found || first); // 다음부터는 찾는 과정 없이 바로 연다
        c = capsNow();
      } else if (!saved && hasAF(c)) {
        save(currentId());
      }
      if (stopped) return stopNow();

      // 4) 연속 자동초점 켜기 + 확대·손전등 지원 여부
      capsRef.current = c;
      if (hasAF(c)) await scanner.applyVideoConstraints(advanced({ focusMode: "continuous" })).catch(() => undefined);
      const zoom = c.zoom && c.zoom.max >= 1.5 ? { min: c.zoom.min, max: c.zoom.max } : undefined;
      setCaps({ zoom, torch: !!c.torch, focus: (c.focusMode ?? []).length > 0 });
      setMsg(scanner.isScanning ? "QR을 네모 안에 맞춰 주세요" : "카메라를 열지 못했어요. 닫았다가 다시 열어 주세요.");
    })().catch((e) => {
      // 예상 못 한 오류도 화면에 알리고 기록
      if (stopped) return stopNow();
      setMsg("카메라를 열지 못했어요. 닫았다가 다시 열어 주세요.");
      cb.current.onError(`카메라 오류: ${String((e as Error)?.message ?? e).slice(0, 80)}`);
    });
    return () => {
      stopped = true;
      clearTimeout(refocusTimer.current);
      scannerRef.current = null;
      if (scanner?.isScanning) scanner.stop().catch(() => undefined);
    };
  }, []);

  const onTap = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = document.querySelector<HTMLVideoElement>(`#${READER_ID} video`);
    if (!v) return;
    const r = v.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    setRing({ x: e.clientX - box.left, y: e.clientY - box.top, key: Date.now() });
    focusAt({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const toggleZoom = async () => {
    const sc = scannerRef.current;
    if (!sc?.isScanning || !caps?.zoom) return;
    const next = !zoomed;
    const value = next ? Math.min(2, caps.zoom.max) : Math.max(1, caps.zoom.min);
    try {
      await sc.applyVideoConstraints(advanced({ zoom: value }));
      setZoomed(next);
    } catch {
      setCaps({ ...caps, zoom: undefined }); // 실제로는 확대가 안 되는 기기 → 버튼 숨김
    }
  };

  const toggleTorch = async () => {
    const sc = scannerRef.current;
    if (!sc?.isScanning || !caps?.torch) return;
    try {
      await sc.applyVideoConstraints(advanced({ torch: !torchOn }));
      setTorchOn(!torchOn);
    } catch {
      setCaps({ ...caps, torch: false }); // 손전등을 켤 수 없는 기기 → 버튼 숨김
    }
  };

  return (
    <div>
      <div className="cam-wrap" onPointerUp={onTap}>
        <div id={READER_ID} className="cam-box" />
        {ring && <span key={ring.key} className="cam-focus" style={{ left: ring.x, top: ring.y }} onAnimationEnd={() => setRing(null)} />}
      </div>
      {caps && (caps.zoom || caps.torch) && (
        <div className="cam-tools">
          {caps.zoom && (
            <button type="button" className={`btn sm${zoomed ? " primary" : ""}`} onClick={toggleZoom}>
              {zoomed ? "확대 끄기" : "2배 확대"}
            </button>
          )}
          {caps.torch && (
            <button type="button" className={`btn sm${torchOn ? " primary" : ""}`} onClick={toggleTorch}>
              {torchOn ? "손전등 끄기" : "손전등"}
            </button>
          )}
        </div>
      )}
      <p className="sub small" style={{ marginTop: 8, textAlign: "center" }}>
        {msg}
      </p>
      <p className="sub small" style={{ marginTop: 2, textAlign: "center" }}>
        너무 가까우면 흐려져요. 한 뼘(15~20cm) 떨어뜨려 주세요{caps?.focus ? ". 흐리면 화면을 한 번 눌러 주세요" : ""}.
      </p>
    </div>
  );
}
