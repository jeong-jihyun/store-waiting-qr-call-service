// 곧차례 대기 상태 모델 — docs/PRJ-0420_기획-통합개정_v1.1.md 4장 기준
// 화면(데모)과 이후 서버(Firestore) 처리에서 같은 규칙을 쓰도록 순수 함수로만 구성한다.

export type Status =
  | "WAITING"
  | "NOTIFIED"
  | "CALLED"
  | "RECALLED"
  | "DEFERRED"
  | "ENTERED"
  | "CANCELLED"
  | "NO_SHOW";

export const STATUS_LABEL: Record<Status, string> = {
  WAITING: "대기",
  NOTIFIED: "곧 차례",
  CALLED: "호출 중",
  RECALLED: "재호출",
  DEFERRED: "미룸",
  ENTERED: "입장 완료",
  CANCELLED: "취소",
  NO_SHOW: "미응답",
};

/** 상태 칩 색 구분: 대기(블루)·곧 차례(오렌지)·호출(레드)·입장(그린)·종료(회색) */
export const STATUS_TONE: Record<Status, "blue" | "orange" | "red" | "green" | "gray"> = {
  WAITING: "blue",
  DEFERRED: "blue",
  NOTIFIED: "orange",
  CALLED: "red",
  RECALLED: "red",
  ENTERED: "green",
  CANCELLED: "gray",
  NO_SHOW: "gray",
};

export const TRANSITIONS: Record<Status, Status[]> = {
  WAITING: ["NOTIFIED", "CALLED", "CANCELLED"],
  NOTIFIED: ["CALLED", "CANCELLED", "DEFERRED"],
  CALLED: ["ENTERED", "NO_SHOW", "RECALLED", "CANCELLED"],
  RECALLED: ["ENTERED", "NO_SHOW", "CANCELLED"],
  DEFERRED: ["WAITING", "CANCELLED"],
  ENTERED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

/** 아직 줄에 서 있는(호출 전) 상태 */
export const QUEUED: Status[] = ["WAITING", "NOTIFIED", "DEFERRED"];
/** 호출되어 응답을 기다리는 상태 */
export const CALLING: Status[] = ["CALLED", "RECALLED"];
export const FINISHED: Status[] = ["ENTERED", "CANCELLED", "NO_SHOW"];

export type Actor = "GUEST" | "STAFF" | "SYSTEM";

export interface WaitingEvent {
  from: Status | null;
  to: Status;
  at: number;
  by: Actor;
  reason?: string;
}

export interface Waiting {
  id: string;
  storeId: string;
  ticket: string; // 대기표 QR에 담는 추측 불가 토큰
  number: number;
  party: number;
  phoneMasked: string; // 목록에는 가린 번호
  phoneLast4: string;
  phone?: string; // 전체 번호(직원이 전화할 때만 보임, 대기 종료 30일 후 자동 삭제)
  note: string;
  source: "QR" | "STAFF";
  status: Status;
  sortKey: number;
  createdAt: number;
  calledAt?: number;
  endedAt?: number;
  recallCount: number;
  deferCount: number;
  notifyConsent: boolean;
  events: WaitingEvent[];
  /** 직원 조정으로 내 앞 팀 수가 늘었을 때 손님 화면에 알리는 표시 */
  orderNotice?: { at: number; before: number; after: number };
  /** 손님이 허용한 웹 푸시 구독(서버만 사용) */
  pushSub?: { endpoint: string; keys: { p256dh: string; auth: string } };
}

export type AcceptMode = "OPEN" | "PAUSED" | "CLOSED";

export interface StoreSettings {
  storeName: string;
  openTime: string; // "11:00"
  closeTime: string; // "20:30"
  maxQueue: number; // 대기 중 최대 팀 수
  notifyAhead: number; // 앞 N팀 남으면 곧 차례 알림
  responseMinutes: number; // 호출 응답 제한(경과해도 자동 미응답 아님)
  deferLimit: number; // 손님당 미루기 횟수
  deferSteps: number; // 미루기 시 뒤로 이동하는 팀 수
  defaultTurnMinutes: number; // 기록이 부족할 때 팀당 예상 소요
  accept: AcceptMode;
  closedDays: number[]; // 정기 휴무 요일(0=일)
  media?: TvMedia; // TV 화면에 틀 영상·사진·방송
  open24h?: boolean; // 24시간 영업: 접수 시간 제한 없음, 번호는 직원이 '번호 다시 시작'을 눌러야만 1번부터
}

/** TV 화면 영상: 영상 위 하단 자막으로 대기순·호출이 계속 보임 */
export type MediaMode = "NONE" | "PLAYLIST" | "YOUTUBE" | "HDMI";
export interface MediaItem {
  id: string;
  kind: "video" | "image";
  url: string;
  name: string;
}
export interface TvMedia {
  mode: MediaMode;
  items: MediaItem[]; // 영상 파일·사진을 순서대로 반복 재생
  youtube: string; // 유튜브 영상 또는 재생목록 주소
  slideSeconds: number; // 사진 한 장 보여 주는 시간
  popup: boolean; // 호출 시 화면 가운데 큰 번호
}
export const DEFAULT_MEDIA: TvMedia = { mode: "NONE", items: [], youtube: "", slideSeconds: 8, popup: true };

/** 유튜브 주소 → 넣어서 틀 주소(embed). 못 알아보면 null */
export function youtubeEmbed(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname)) return null;
  const list = u.searchParams.get("list");
  let id = u.searchParams.get("v") ?? "";
  if (u.hostname.endsWith("youtu.be")) id = u.pathname.slice(1);
  const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/);
  if (m) id = m[1];
  if (id && !/^[\w-]{6,20}$/.test(id)) id = "";
  const q = "autoplay=1&mute=1&controls=0&rel=0&playsinline=1&loop=1";
  if (list && /^[\w-]{10,64}$/.test(list)) return `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&${q}`;
  if (id) return `https://www.youtube-nocookie.com/embed/${id}?${q}&playlist=${id}`;
  return null;
}

/** 저장 전에 TV 영상 설정 정리(서버·체험판 공통) */
export function cleanMedia(p: unknown, cur: TvMedia = DEFAULT_MEDIA): TvMedia {
  const m = (p ?? {}) as Partial<TvMedia>;
  const out: TvMedia = { ...DEFAULT_MEDIA, ...cur };
  if (m.mode && ["NONE", "PLAYLIST", "YOUTUBE", "HDMI"].includes(m.mode)) out.mode = m.mode;
  if (Array.isArray(m.items))
    out.items = m.items
      .filter((x) => x && typeof x.url === "string" && /^https:\/\//.test(x.url) && (x.kind === "video" || x.kind === "image"))
      .slice(0, 30)
      .map((x) => ({ id: String(x.id || x.url).slice(0, 80), kind: x.kind, url: x.url.slice(0, 600), name: String(x.name || "").slice(0, 60) }));
  if (typeof m.youtube === "string") out.youtube = m.youtube.trim().slice(0, 300);
  if (typeof m.slideSeconds === "number" && Number.isFinite(m.slideSeconds)) out.slideSeconds = Math.max(3, Math.min(60, Math.round(m.slideSeconds)));
  if (typeof m.popup === "boolean") out.popup = m.popup;
  return out;
}

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: "오늘의 국수(예시 매장)",
  openTime: "11:00",
  closeTime: "20:30",
  maxQueue: 30,
  notifyAhead: 2,
  responseMinutes: 5,
  deferLimit: 1,
  deferSteps: 2,
  defaultTurnMinutes: 5,
  accept: "OPEN",
  closedDays: [],
};

export class TransitionError extends Error {
  code = 409;
}

export function canTransition(from: Status, to: Status) {
  return TRANSITIONS[from].includes(to);
}

export function transition(
  w: Waiting,
  to: Status,
  by: Actor,
  now: number,
  reason?: string
): Waiting {
  if (!canTransition(w.status, to)) {
    throw new TransitionError(`${STATUS_LABEL[w.status]} 상태에서는 ${STATUS_LABEL[to]}(으)로 바꿀 수 없어요.`);
  }
  const next: Waiting = {
    ...w,
    status: to,
    events: [...w.events, { from: w.status, to, at: now, by, reason }],
  };
  if (to === "CALLED" || to === "RECALLED") next.calledAt = now;
  if (to === "RECALLED") next.recallCount = w.recallCount + 1;
  if (FINISHED.includes(to)) next.endedAt = now;
  return next;
}

/** 대기열 순서(호출 전 팀만) */
export function queueOrder(list: Waiting[]) {
  return list.filter((w) => QUEUED.includes(w.status)).sort((a, b) => a.sortKey - b.sortKey);
}

/** 내 앞 팀 수: 호출 전 상태 중 나보다 앞선 팀 */
export function aheadCount(list: Waiting[], id: string) {
  const order = queueOrder(list);
  const idx = order.findIndex((w) => w.id === id);
  return idx < 0 ? 0 : idx;
}

/** 최근 입장 간격으로 팀당 평균 소요(분) 추정. 기록 3건 미만이면 기본값 */
export function turnMinutes(list: Waiting[], settings: StoreSettings) {
  const ends = list
    .filter((w) => w.status === "ENTERED" && w.endedAt)
    .map((w) => w.endedAt as number)
    .sort((a, b) => a - b)
    .slice(-11);
  if (ends.length < 4) return { minutes: settings.defaultTurnMinutes, basis: "기본값" as const };
  const gaps = ends.slice(1).map((t, i) => t - ends[i]);
  const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length / 60000;
  return { minutes: Math.min(30, Math.max(1, Math.round(avg))), basis: "최근 입장 기록" as const };
}

export function estimateWait(list: Waiting[], id: string, settings: StoreSettings) {
  const ahead = aheadCount(list, id);
  const t = turnMinutes(list, settings);
  const calling = list.filter((w) => CALLING.includes(w.status)).length;
  return { ahead, minutes: (ahead + (calling ? 1 : 0)) * t.minutes, basis: t.basis };
}

/** 앞 팀 수가 기준 이하가 된 대기 건은 곧 차례(NOTIFIED)로 바꾼다 — 자동 '호출'은 하지 않는다 */
export function applyAutoNotify(list: Waiting[], settings: StoreSettings, now: number) {
  const order = queueOrder(list);
  const toNotify = new Set(
    order.filter((w, i) => w.status === "WAITING" && i < settings.notifyAhead).map((w) => w.id)
  );
  if (!toNotify.size) return list;
  return list.map((w) =>
    toNotify.has(w.id) ? transition(w, "NOTIFIED", "SYSTEM", now, `앞 ${settings.notifyAhead}팀 이하`) : w
  );
}

/** 손님 미루기: 정책 범위 안에서 뒤로 N팀 이동 */
export function deferWaiting(list: Waiting[], id: string, settings: StoreSettings, now: number) {
  const w = list.find((x) => x.id === id);
  if (!w) throw new TransitionError("대기 건을 찾을 수 없어요.");
  if (w.deferCount >= settings.deferLimit) throw new TransitionError(`미루기는 ${settings.deferLimit}회까지 가능해요.`);
  const order = queueOrder(list);
  const idx = order.findIndex((x) => x.id === id);
  if (idx < 0) throw new TransitionError("호출 전 대기 건만 미룰 수 있어요.");
  const target = order[Math.min(order.length - 1, idx + settings.deferSteps)];
  if (target.id === id) throw new TransitionError("뒤에 기다리는 팀이 없어 미룰 수 없어요.");
  const after = order[order.indexOf(target) + 1];
  const sortKey = after ? (target.sortKey + after.sortKey) / 2 : target.sortKey + 1000;
  let moved = w;
  if (moved.status === "WAITING") moved = transition(moved, "NOTIFIED", "SYSTEM", now);
  moved = transition(moved, "DEFERRED", "GUEST", now, `뒤로 ${settings.deferSteps}팀`);
  moved = transition(moved, "WAITING", "SYSTEM", now);
  moved = { ...moved, sortKey, deferCount: w.deferCount + 1 };
  return list.map((x) => (x.id === id ? moved : x));
}

export function maskPhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  return { masked: `${d.slice(0, 3)}-****-${d.slice(-4)}`, last4: d.slice(-4) };
}

/** 010-1234-5678 형태로 */
export function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d;
}

export function isValidPhone(raw: string) {
  return /^01[016789]\d{7,8}$/.test(raw.replace(/\D/g, ""));
}

/** 집계: 모든 숫자가 같은 분모(오늘 접수 전체)에서 나오도록 한다 */
export function summarize(list: Waiting[]) {
  const by = (s: Status[]) => list.filter((w) => s.includes(w.status)).length;
  const entered = list.filter((w) => w.status === "ENTERED" && w.endedAt);
  const avgWait = entered.length
    ? Math.round(
        entered.reduce((s, w) => s + ((w.calledAt ?? w.endedAt!) - w.createdAt), 0) / entered.length / 60000
      )
    : null;
  return {
    total: list.length,
    queued: by(QUEUED),
    calling: by(CALLING),
    entered: by(["ENTERED"]),
    cancelled: by(["CANCELLED"]),
    noShow: by(["NO_SHOW"]),
    avgWait,
  };
}

export function hourly(list: Waiting[]) {
  const map = new Map<number, { count: number; waits: number[] }>();
  for (const w of list) {
    const h = new Date(w.createdAt).getHours();
    const row = map.get(h) ?? { count: 0, waits: [] };
    row.count++;
    if (w.status === "ENTERED" && w.calledAt) row.waits.push((w.calledAt - w.createdAt) / 60000);
    map.set(h, row);
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([h, r]) => ({
      hour: h,
      count: r.count,
      avgWait: r.waits.length ? Math.round(r.waits.reduce((s, x) => s + x, 0) / r.waits.length) : null,
    }));
}

/** 접수 시간 안인지(분 단위). 종료가 시작보다 이르면 자정을 넘기는 영업으로 본다 */
/** 화면에 보여 줄 접수 시간 */
export function hoursLabel(settings: StoreSettings) {
  return settings.open24h ? "24시간" : `${settings.openTime}~${settings.closeTime}`;
}

export function withinHours(settings: StoreSettings, minutesOfDay: number) {
  if (settings.open24h) return true;
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const o = toMin(settings.openTime);
  const c = toMin(settings.closeTime);
  if (o === c) return true;
  return o < c ? minutesOfDay >= o && minutesOfDay < c : minutesOfDay >= o || minutesOfDay < c;
}

/** 스캔한 글자에서 대기표 토큰을 꺼낸다: URL(?t=), NC:토큰, 토큰만 모두 허용 */
export function parseTicket(raw: string): string | null {
  const v = raw.trim();
  const m = v.match(/[?&]t=([A-Za-z0-9]{6,32})/) || v.match(/^NC:([A-Za-z0-9]{6,32})$/i) || v.match(/^([A-Za-z0-9]{6,32})$/);
  return m ? m[1].toUpperCase() : null;
}

// ---------- 대기순 바로잡기 ----------
export const UNDO_MINUTES = 10;

/** 잘못 누른 입장·취소·미응답을 10분 안에 직전 상태로 되돌린다(순서 값은 그대로라 원래 자리로 돌아감) */
export function undoFinish(w: Waiting, now: number, reason: string): Waiting {
  if (!FINISHED.includes(w.status) || !w.endedAt) throw new TransitionError("끝난 대기만 되돌릴 수 있어요.");
  if (now - w.endedAt > UNDO_MINUTES * 60000) throw new TransitionError(`처리 후 ${UNDO_MINUTES}분이 지나 되돌릴 수 없어요.`);
  const last = w.events[w.events.length - 1];
  const prev = last?.from;
  if (!prev || FINISHED.includes(prev)) throw new TransitionError("되돌릴 이전 상태가 없어요.");
  return {
    ...w,
    status: prev,
    endedAt: undefined,
    events: [...w.events, { from: w.status, to: prev, at: now, by: "STAFF", reason: `되돌리기 · ${reason}` }],
  };
}

export type RejoinAt = "FIRST" | "NEXT" | "LAST";
export const REJOIN_LABEL: Record<RejoinAt, string> = { FIRST: "맨 앞", NEXT: "다음 순서(1팀 뒤)", LAST: "맨 뒤" };

/** 대기열 안의 원하는 위치(0=맨 앞)에 들어갈 순서 값 */
export function sortKeyAt(order: Waiting[], index: number, selfId?: string) {
  const list = order.filter((x) => x.id !== selfId);
  const i = Math.max(0, Math.min(index, list.length));
  const before = list[i - 1];
  const after = list[i];
  if (!before && !after) return 1000;
  if (!before) return after.sortKey - 1000;
  if (!after) return before.sortKey + 1000;
  return (before.sortKey + after.sortKey) / 2;
}

/** 미응답 손님 다시 넣기: 같은 번호로 대기 상태로 되돌리고 고른 위치에 넣는다 */
export function rejoin(list: Waiting[], id: string, at: RejoinAt, now: number, reason: string): Waiting[] {
  const w = list.find((x) => x.id === id);
  if (!w || w.status !== "NO_SHOW") throw new TransitionError("미응답 처리된 손님만 다시 넣을 수 있어요.");
  const order = queueOrder(list);
  const index = at === "FIRST" ? 0 : at === "NEXT" ? 1 : order.length;
  const moved: Waiting = {
    ...w,
    status: "WAITING",
    endedAt: undefined,
    calledAt: undefined,
    sortKey: sortKeyAt(order, index),
    events: [...w.events, { from: "NO_SHOW", to: "WAITING", at: now, by: "STAFF", reason: `다시 넣기(${REJOIN_LABEL[at]}) · ${reason}` }],
  };
  return list.map((x) => (x.id === id ? moved : x));
}

/** 직원이 순서 옮기기: index = 옮길 위치(0=맨 앞). 사유를 이력에 남긴다 */
export function moveTo(list: Waiting[], id: string, index: number, now: number, reason: string): Waiting[] {
  const order = queueOrder(list);
  const from = order.findIndex((x) => x.id === id);
  if (from < 0) throw new TransitionError("호출 전 대기만 순서를 옮길 수 있어요.");
  if (!reason.trim()) throw new TransitionError("옮기는 사유를 골라 주세요.");
  const to = Math.max(0, Math.min(index, order.length - 1));
  if (to === from) return list;
  const w = order[from];
  const moved: Waiting = {
    ...w,
    sortKey: sortKeyAt(order, to, id),
    events: [...w.events, { from: w.status, to: w.status, at: now, by: "STAFF", reason: `순서 옮김 ${from + 1}→${to + 1}번째 · ${reason}` }],
  };
  return list.map((x) => (x.id === id ? moved : x));
}

/** 조정 전후를 비교해 앞 팀 수가 늘어난 손님에게 표시를 단다 */
export function markOrderNotices(before: Waiting[], after: Waiting[], now: number, actorId?: string): Waiting[] {
  const pos = (l: Waiting[]) => new Map(queueOrder(l).map((w, i) => [w.id, i]));
  const b = pos(before);
  const a = pos(after);
  return after.map((w) => {
    const pb = b.get(w.id);
    const pa = a.get(w.id);
    if (w.id === actorId || pb === undefined || pa === undefined || pa <= pb) return w;
    return { ...w, orderNotice: { at: now, before: pb, after: pa } };
  });
}
