"use client";
import { useEffect, useRef, useState } from "react";
import { TvMedia, youtubeEmbed } from "@/lib/queue.ts";

/** TV 화면 배경: 영상·사진 반복 / 유튜브 / HDMI 캡처(방송) */
export function MediaStage({ media }: { media: TvMedia }) {
  if (media.mode === "PLAYLIST") return <Playlist media={media} />;
  if (media.mode === "YOUTUBE") {
    const src = youtubeEmbed(media.youtube);
    return src ? <iframe className="tv-media-el" src={src} allow="autoplay; encrypted-media; picture-in-picture" title="매장 영상" /> : <Empty text="관리자 화면에서 유튜브 주소를 넣어 주세요" />;
  }
  if (media.mode === "HDMI") return <Capture />;
  return null;
}

function Empty({ text }: { text: string }) {
  return <div className="tv-media-empty">{text}</div>;
}

function Playlist({ media }: { media: TvMedia }) {
  const items = media.items;
  const [i, setI] = useState(0);
  const [fails, setFails] = useState(0);
  const idx = items.length ? i % items.length : 0;
  const cur = items[idx];
  const next = () => setI((x) => x + 1);
  useEffect(() => {
    if (cur?.kind !== "image") return;
    const t = setTimeout(next, media.slideSeconds * 1000);
    return () => clearTimeout(t);
  }, [cur?.id, cur?.kind, i, media.slideSeconds]);
  if (!cur) return <Empty text="관리자 화면에서 영상·사진을 올려 주세요" />;
  if (fails >= items.length * 2) return <Empty text="영상을 불러오지 못했어요. 인터넷 연결을 확인해 주세요" />;
  const onError = () => {
    setFails((f) => f + 1);
    setTimeout(next, 1500);
  };
  if (cur.kind === "image")
    // eslint-disable-next-line @next/next/no-img-element
    return <img key={`${cur.id}-${i}`} className="tv-media-el" src={cur.url} alt="" onLoad={() => setFails(0)} onError={onError} />;
  return (
    <video
      key={`${cur.id}-${items.length === 1 ? 0 : i}`}
      className="tv-media-el"
      src={cur.url}
      autoPlay
      muted
      playsInline
      loop={items.length === 1}
      onPlaying={() => setFails(0)}
      onEnded={next}
      onError={onError}
    />
  );
}

const DEV_KEY = "nextcall-hdmi-device";

/** HDMI 캡처 장치(UVC)를 카메라처럼 열어 방송 화면을 보여 줌. 장치 선택은 이 TV 기기에 저장 */
function Capture() {
  const ref = useRef<HTMLVideoElement>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [on, setOn] = useState(false);

  const open = async (deviceId: string) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (ref.current) ref.current.srcObject = stream;
      try {
        localStorage.setItem(DEV_KEY, deviceId);
      } catch {}
      setOn(true);
      setDevices(null);
      setMsg(null);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        setOn(false);
        setMsg("방송 장치 연결이 끊겼어요. 다시 골라 주세요");
      });
    } catch {
      setOn(false);
      setMsg("방송 장치를 열지 못했어요. 캡처 장치 연결과 카메라 권한을 확인해 주세요");
    }
  };
  const pick = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      s.getTracks().forEach((t) => t.stop());
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      if (!list.length) return setMsg("연결된 캡처 장치를 찾지 못했어요");
      setDevices(list);
    } catch {
      setMsg("카메라(캡처 장치) 권한을 허용해 주세요");
    }
  };
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(DEV_KEY);
    } catch {}
    if (saved) open(saved);
    const v = ref.current;
    return () => {
      (v?.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <>
      <video ref={ref} className="tv-media-el" autoPlay muted playsInline style={{ visibility: on ? "visible" : "hidden" }} />
      {!on && (
        <div className="tv-media-empty">
          <div style={{ display: "grid", gap: 12, justifyItems: "center" }}>
            <span>{msg ?? "방송을 틀려면 HDMI 캡처 장치를 골라 주세요"}</span>
            {devices ? (
              devices.map((d, n) => (
                <button key={d.deviceId} className="btn" onClick={() => open(d.deviceId)}>
                  {d.label || `장치 ${n + 1}`}
                </button>
              ))
            ) : (
              <button className="btn primary" onClick={pick}>
                방송 장치 고르기
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
