"use client";
// 화면이 쓰는 데이터·동작의 단일 입구. NEXT_PUBLIC_DATA_MODE=live 면 Firebase, 아니면 체험판(브라우저 저장).
// 모든 동작은 Promise 를 돌려준다(체험판도 같은 모양).
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LIVE } from "./firebase/client.ts";
import * as demo from "./demoStore.ts";
import { live, usePublic, useStaffState } from "./live.ts";
import type { DeviceKind, ErrorKind, NewWaitingInput, StaffRole, StoreView } from "./demoStore.ts";
import type { RejoinAt, Status, StoreSettings, Waiting } from "./queue.ts";

export type { NoticeLog, DemoState, Device, DeviceKind, ErrorKind, ErrorLog, Staff, StaffRole, Store, StoreView, NewWaitingInput } from "./demoStore.ts";
export { useNow, deviceOnline, isClosedToday, thisDeviceId } from "./demoStore.ts";
import { withinHours } from "./queue.ts";
/** 한국 시간 기준 지금 접수 시간인지 */
export const isOpenNow = (settings: StoreSettings, now = Date.now()) => {
  const d = new Date(now + 9 * 3600000);
  return withinHours(settings, d.getUTCHours() * 60 + d.getUTCMinutes());
};
export { LIVE };

const urlParam = (k: string) => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(k));
const MY = (s: string) => `nextcall-my-ticket:${s}`;

/** 현재 화면의 매장 기준 데이터 */
export function useDemo(): StoreView | null {
  const demoView = demo.useDemo();
  const path = usePathname();
  const isPublic = path.startsWith("/guest") || path.startsWith("/display") || path.startsWith("/poster");
  const [params, setParams] = useState<{ s: string; t: string | null } | null>(null);
  useEffect(() => {
    if (!LIVE) return;
    const s = urlParam("s") ?? "";
    let t = urlParam("t");
    if (!t && s && path.startsWith("/guest")) t = getMyTicket(s);
    setParams({ s, t: t ? t.toUpperCase() : null });
  }, [path]);
  const pub = usePublic(LIVE && isPublic && params ? params.s : "", LIVE && isPublic ? params?.t ?? null : null);
  const staff = useStaffState();
  if (!LIVE) return demoView;
  if (isPublic) return pub;
  if (!staff || !staff.stores.length) return null;
  const q = urlParam("s");
  const id = q && staff.stores.some((x) => x.id === q) ? q : staff.activeStoreId;
  return demo.viewOf(staff, id);
}

// ---------- 내 대기표(손님 기기) ----------
export function getMyTicket(storeId?: string): string | null {
  try {
    return LIVE ? (storeId ? localStorage.getItem(MY(storeId)) : null) : demo.getMyTicket();
  } catch {
    return null;
  }
}
export function setMyTicket(id: string | null, storeId?: string) {
  if (!LIVE) return demo.setMyTicket(id);
  try {
    if (!storeId) return;
    if (id) localStorage.setItem(MY(storeId), id);
    else localStorage.removeItem(MY(storeId));
  } catch {}
}

// ---------- 대기 처리 ----------
const sync = async <T>(fn: () => T) => fn();
// 실서비스: 대기 ID(=대기표 토큰)로 어느 매장 건인지 찾는다
const liveCache = { storeOf: (id: string) => live.findByTicket(id)?.storeId ?? "" };

export const callWaiting = (id: string) => (LIVE ? live.action(liveCache.storeOf(id), { op: "status", id, to: "CALLED" }) : sync(() => demo.callWaiting(id)));
export const changeStatus = (id: string, to: Status, reason?: string) =>
  LIVE ? live.action(liveCache.storeOf(id), { op: "status", id, to, reason }) : sync(() => demo.changeStatus(id, to, reason));
export const enterByScan = (id: string, source: string) => (LIVE ? live.action(liveCache.storeOf(id), { op: "scan", id, source }) : sync(() => demo.enterByScan(id, source)));
export const undoWaiting = (id: string, reason: string) => (LIVE ? live.action(liveCache.storeOf(id), { op: "undo", id, reason }) : sync(() => demo.undoWaiting(id, reason)));
export const rejoinWaiting = (id: string, at: RejoinAt, reason: string) =>
  LIVE ? live.action(liveCache.storeOf(id), { op: "rejoin", id, at, reason }) : sync(() => demo.rejoinWaiting(id, at, reason));
export const moveWaiting = (id: string, index: number, reason: string) =>
  LIVE ? live.action(liveCache.storeOf(id), { op: "move", id, index, reason }) : sync(() => demo.moveWaiting(id, index, reason));

export type AddResult = { ok: true; waiting: Pick<Waiting, "id" | "number"> } | { ok: false; reason: "CLOSED" | "PAUSED" | "FULL" | "DUPLICATE" | "HOLIDAY" | "HOURS" | "INVALID"; waiting?: Pick<Waiting, "id" | "number"> };

export async function addWaiting(input: NewWaitingInput & { enterNow?: boolean }, storeId: string): Promise<AddResult> {
  if (!LIVE) {
    const r = demo.addWaiting(input, storeId);
    if (r.ok && input.enterNow) demo.enterByScan(r.waiting.id, "대기 없이 바로 입장");
    return r;
  }
  if (input.source === "QR") {
    const r = await live.guestJoin(storeId, input);
    if (r.ok) return { ok: true, waiting: { id: r.ticket, number: r.number } };
    return { ok: false, reason: r.reason, waiting: "ticket" in r && r.ticket ? { id: r.ticket, number: r.number! } : undefined };
  }
  const r = await live.action(storeId, { op: "join", party: input.party, phone: input.phone, note: input.note, enterNow: !!input.enterNow });
  return { ok: true, waiting: { id: "", number: r.number ?? 0 } };
}
export const guestCancel = (id: string, storeId: string) => (LIVE ? live.guestTicket(storeId, id, "cancel") : sync(() => demo.guestCancel(id)));
export const guestDefer = (id: string, storeId: string) => (LIVE ? live.guestTicket(storeId, id, "defer") : sync(() => demo.guestDefer(id)));
export const findByTicket = (token: string) => (LIVE ? live.findByTicket(token) : demo.findByTicket(token));

// ---------- 매장·직원 ----------
export const saveSettings = (patch: Partial<StoreSettings>, storeId: string) =>
  LIVE ? live.store({ op: "settings", storeId, settings: patch }) : sync(() => demo.saveSettings(patch, storeId));
export const selectStore = (id: string) => (LIVE ? live.selectStore(id) : demo.selectStore(id));
export const addStore = async (name: string) => (LIVE ? ((await live.store({ op: "create", name })).storeId as string) : demo.addStore(name));
export const deleteStore = (id: string) => (LIVE ? live.store({ op: "delete", storeId: id }) : sync(() => demo.deleteStore(id)));
export const addStaff = (name: string, role: StaffRole, storeId: string) =>
  LIVE ? live.store({ op: "invite", storeId, name, role }) : sync(() => demo.addStaff(name, role, storeId));
export const setStaffActive = (id: string, active: boolean, storeId: string) =>
  LIVE ? live.store({ op: "staffActive", storeId, staffId: id, active }) : sync(() => demo.patchStaff(id, { active }));
export const reissueInvite = (id: string, storeId: string) => (LIVE ? live.store({ op: "reissue", storeId, staffId: id }) : sync(() => demo.reissueInvite(id)));
export const joinByCode = (code: string) => live.store({ op: "joinByCode", code });

// ---------- 기기·오류·비상 ----------
export function heartbeat(kind: DeviceKind, name: string, detail: string, storeId: string) {
  const base = demo.thisDeviceId();
  const id = kind === "SCANNER" ? `${base}-${detail.replace(/[^\w-]/g, "")}` : `${base}-${kind}`;
  if (LIVE) return live.heartbeat(storeId, id, kind, name, detail);
  return sync(() => demo.heartbeat(kind, name, detail, storeId));
}
export const removeDevice = (id: string, storeId: string) => (LIVE ? live.removeDevice(storeId, id) : sync(() => demo.removeDevice(id)));
export const logError = (kind: ErrorKind, message: string, storeId: string) => (LIVE ? live.logError(storeId, kind, message) : sync(() => demo.logError(kind, message, storeId)));
export const resolveError = (id: string, resolved: boolean, storeId: string) => (LIVE ? live.resolveError(storeId, id, resolved) : sync(() => demo.resolveError(id, resolved)));
export const pauseAllStores = () => (LIVE ? live.store({ op: "pauseAll" }) : sync(() => demo.pauseAllStores()));
export const repairQueue = async (storeId: string) =>
  (LIVE ? await live.store({ op: "repair", storeId }) : demo.repairQueue(storeId)) as { reordered: number; duplicates: number };
export const resetNumbering = (storeId: string) => (LIVE ? live.store({ op: "resetNumbering", storeId }) : sync(() => demo.resetNumbering(storeId)));
export const resetDemo = () => demo.resetDemo();
export type { RecordRow, AuditRow } from "./live.ts";
export const fetchRecords = (storeId: string, from: string, to: string, audit = false) => live.records(storeId, from, to, audit);
export const retryNotice = (logId: string, storeId: string) => (LIVE ? live.retryNotice(storeId, logId) : Promise.resolve());

// ---------- TV 영상·사진 ----------
/** 영상·사진 파일 올리기(실서비스만). 끝나면 공개 주소를 돌려준다 */
export async function uploadMedia(file: File, storeId: string, onProgress?: (pct: number) => void): Promise<string> {
  if (!LIVE) throw new Error("체험판에서는 파일을 올릴 수 없어요. 주소로 추가해 주세요.");
  const { upload } = await import("@vercel/blob/client");
  const token = await live.idToken();
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-60) || "file";
  const r = await upload(`media/${storeId}/${safe}`, file, {
    access: "public",
    handleUploadUrl: "/api/staff/media",
    clientPayload: JSON.stringify({ storeId }),
    headers: { authorization: `Bearer ${token}` },
    multipart: file.size > 20 * 1024 * 1024,
    onUploadProgress: (e) => onProgress?.(Math.round(e.percentage)),
  });
  return r.url;
}
/** 목록에서 뺀 파일 지우기(올린 파일만, 실패해도 목록은 정상) */
export async function deleteMedia(url: string, storeId: string) {
  if (!LIVE) return;
  const token = await live.idToken();
  await fetch("/api/staff/media/delete", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ storeId, url }) }).catch(() => {});
}
