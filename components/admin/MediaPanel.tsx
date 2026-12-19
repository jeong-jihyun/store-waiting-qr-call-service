"use client";
import { useRef, useState } from "react";
import { DEFAULT_MEDIA, MediaItem, MediaMode, TvMedia, youtubeEmbed } from "@/lib/queue.ts";
import { deleteMedia, saveSettings, uploadMedia, useDemo } from "@/lib/data.ts";
import { LIVE } from "@/lib/firebase/client.ts";
import { Icon, Loading, attempt, toast } from "@/components/ui.tsx";

const MODES: { key: MediaMode; label: string; desc: string }[] = [
  { key: "NONE", label: "대기 화면만", desc: "영상 없이 호출 번호·대기 팀 수를 크게 보여 줘요." },
  { key: "PLAYLIST", label: "영상·사진 반복", desc: "올린 MP4 영상과 사진(메뉴판 등)을 순서대로 반복해요." },
  { key: "YOUTUBE", label: "유튜브", desc: "유튜브 영상이나 재생목록 주소를 틀어요. 광고가 나올 수 있어요." },
  { key: "HDMI", label: "TV 방송(셋톱박스)", desc: "HDMI 캡처 장치로 받은 방송 화면을 틀어요. TV 쪽 기기에서 한 번 장치를 골라야 해요." },
];

const kindOf = (name: string, type = ""): MediaItem["kind"] | null =>
  type.startsWith("video/") || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(name) ? "video" : type.startsWith("image/") || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(name) ? "image" : null;

export function MediaPanel() {
  const s = useDemo();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [yt, setYt] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!s) return <Loading />;
  const m: TvMedia = { ...DEFAULT_MEDIA, ...s.settings.media };
  const save = (patch: Partial<TvMedia>, ok?: string) => attempt(() => saveSettings({ media: { ...m, ...patch } }, s.storeId), ok);
  const tvUrl = `/display?s=${s.storeId}`;

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const added: MediaItem[] = [];
    for (const f of Array.from(files)) {
      const kind = kindOf(f.name, f.type);
      if (!kind) {
        toast(`${f.name}: MP4·WEBM 영상이나 JPG·PNG 사진만 올릴 수 있어요`);
        continue;
      }
      try {
        setBusy(`${f.name} 올리는 중 0%`);
        const u = await uploadMedia(f, s.storeId, (p) => setBusy(`${f.name} 올리는 중 ${p}%`));
        added.push({ id: u, kind, url: u, name: f.name.slice(0, 60) });
      } catch (e) {
        toast((e as Error).message || "올리지 못했어요");
      }
    }
    setBusy(null);
    if (fileRef.current) fileRef.current.value = "";
    if (added.length) await save({ items: [...m.items, ...added].slice(0, 30), mode: m.mode === "NONE" ? "PLAYLIST" : m.mode }, `${added.length}개를 추가했어요`);
  };
  const addUrl = async () => {
    const u = url.trim();
    if (!/^https:\/\//.test(u)) return toast("https:// 로 시작하는 주소를 넣어 주세요");
    const kind = kindOf(new URL(u).pathname);
    if (!kind) return toast("주소 끝이 .mp4 · .webm · .jpg · .png 인 파일 주소만 넣을 수 있어요");
    if (await save({ items: [...m.items, { id: u, kind, url: u, name: decodeURIComponent(u.split("/").pop() || "파일").slice(0, 60) }].slice(0, 30), mode: m.mode === "NONE" ? "PLAYLIST" : m.mode }, "추가했어요")) setUrl("");
  };
  const move = (i: number, d: -1 | 1) => {
    const items = [...m.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    save({ items });
  };
  const remove = async (it: MediaItem) => {
    if (await save({ items: m.items.filter((x) => x.id !== it.id) }, "목록에서 뺐어요")) deleteMedia(it.url, s.storeId);
  };
  const ytVal = yt ?? m.youtube;
  const ytOk = !ytVal || !!youtubeEmbed(ytVal);

  return (
    <div className="stack">
      <section className="card">
        <div className="card-title">
          <h2>TV에 틀 것</h2>
          <a className="btn sm" href={tvUrl} target="_blank" rel="noreferrer">
            TV 화면 열기
          </a>
        </div>
        <p className="sub small" style={{ marginBottom: 12 }}>
          무엇을 틀어도 화면 아래 자막에 대기순과 지금 호출 번호가 계속 떠 있어요.
        </p>
        <div className="stack" style={{ gap: 8 }}>
          {MODES.map((x) => (
            <label key={x.key} className="check" style={{ padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12, background: m.mode === x.key ? "var(--green-bg)" : undefined }}>
              <input type="radio" name="tvmode" checked={m.mode === x.key} onChange={() => save({ mode: x.key }, `${x.label}로 바꿨어요`)} />
              <span>
                <b>{x.label}</b>
                <br />
                <span className="sub small">{x.desc}</span>
              </span>
            </label>
          ))}
        </div>
        <label className="check" style={{ marginTop: 14 }}>
          <input type="checkbox" checked={m.popup} onChange={(e) => save({ popup: e.target.checked }, e.target.checked ? "호출 시 큰 번호를 띄워요" : "호출 번호는 자막에만 보여요")} />
          <span>
            <b>호출하면 영상 위에 큰 번호 띄우기</b>
            <br />
            <span className="sub small">꺼 두면 아래 자막에서만 호출 번호를 강조해요.</span>
          </span>
        </label>
      </section>

      {m.mode === "PLAYLIST" && (
        <section className="card">
          <div className="card-title">
            <h2>영상·사진 목록</h2>
            <span className="sub small num">{m.items.length} / 30개</span>
          </div>
          <div className="big-actions" style={{ marginTop: 0 }}>
            <button className="btn primary big-btn" disabled={!!busy || !LIVE} onClick={() => fileRef.current?.click()}>
              <Icon name="plus" />
              파일 올리기
            </button>
            <label className="field" style={{ gap: 4 }}>
              <span className="sub small">사진 한 장 보여 주는 시간</span>
              <select className="input" value={m.slideSeconds} onChange={(e) => save({ slideSeconds: Number(e.target.value) })}>
                {[5, 8, 10, 15, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    {n}초
                  </option>
                ))}
              </select>
            </label>
          </div>
          <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime,image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          <p className="sub small" style={{ marginTop: 8 }}>
            {busy ?? (LIVE ? "MP4 영상(파일당 300MB까지)·JPG·PNG 사진. 영상은 소리 없이 반복돼요." : "체험판에서는 파일을 올릴 수 없어요. 아래에 파일 주소를 넣어 보세요.")}
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <input className="input" placeholder="또는 파일 주소(https://… .mp4 / .jpg)" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addUrl()} />
            <button className="btn" onClick={addUrl} disabled={!url.trim()}>
              추가
            </button>
          </div>
          <div className="list" style={{ marginTop: 8 }}>
            {m.items.length === 0 && <p className="sub small" style={{ padding: "14px 0" }}>아직 없어요. 파일을 올리거나 주소를 넣어 주세요.</p>}
            {m.items.map((it, i) => (
              <div key={it.id} className="row">
                <span className={`chip ${it.kind === "video" ? "green" : "gray"}`}>{it.kind === "video" ? "영상" : "사진"}</span>
                <div className="body">
                  <div className="title ellipsis">
                    {i + 1}. {it.name || "파일"}
                  </div>
                </div>
                <div className="actions">
                  <button className="btn sm" aria-label="위로" disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button className="btn sm" aria-label="아래로" disabled={i === m.items.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button className="btn sm" onClick={() => remove(it)}>
                    빼기
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {m.mode === "YOUTUBE" && (
        <section className="card">
          <div className="card-title">
            <h2>유튜브 주소</h2>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="input" placeholder="https://www.youtube.com/watch?v=… 또는 재생목록 주소" value={ytVal} onChange={(e) => setYt(e.target.value)} />
            <button className="btn primary" disabled={!ytOk || ytVal === m.youtube} onClick={async () => (await save({ youtube: ytVal }, "저장했어요")) && setYt(null)}>
              저장
            </button>
          </div>
          <p className="sub small" style={{ marginTop: 8, color: ytOk ? undefined : "var(--danger, #c0392b)" }}>
            {ytOk ? "영상 하나 또는 재생목록(list=…) 주소를 넣으면 소리 없이 반복 재생돼요. 퍼가기를 막은 영상은 재생되지 않아요." : "유튜브 영상 주소가 아니에요."}
          </p>
        </section>
      )}

      {m.mode === "HDMI" && (
        <section className="card">
          <div className="card-title">
            <h2>TV 방송 연결 방법</h2>
          </div>
          <ol className="sub" style={{ paddingLeft: 20, lineHeight: 1.8 }}>
            <li>셋톱박스 HDMI 출력을 <b>USB HDMI 캡처 장치</b>에 꽂아요.</li>
            <li>캡처 장치를 TV에 연결된 미니PC·노트북의 USB에 꽂아요.</li>
            <li>그 기기에서 크롬으로 TV 화면을 열고, 화면의 <b>방송 장치 고르기</b>를 눌러 캡처 장치를 고른 뒤 카메라 권한을 허용해요.</li>
            <li>한 번 고르면 그 기기는 다음부터 자동으로 방송을 틀어요.</li>
          </ol>
          <p className="sub small" style={{ marginTop: 8 }}>스마트TV 자체 브라우저나 셋톱박스만으로는 방송 화면을 가져올 수 없어요. 저작권 있는 방송은 매장 공연권 규정을 확인해 주세요.</p>
        </section>
      )}
    </div>
  );
}
