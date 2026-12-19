// Firebase Admin(서버 전용). 모든 대기 변경은 여기 트랜잭션을 거친다.
import "server-only";
import { App, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Firestore, getFirestore } from "firebase-admin/firestore";
import type { StoreSettings, Waiting } from "../queue.ts";
import { DEFAULT_SETTINGS } from "../queue.ts";
import { Board, StoreDoc, buildBoard, queueScope, settle } from "./ops.ts";
import { planNotices } from "./notify-plan.ts";
import { randomBytes } from "node:crypto";

const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** 추측할 수 없는 토큰(대기표 12자리, 초대 코드 6자리) */
export const token = (n = 12) => Array.from(randomBytes(n), (b) => ALNUM[b % ALNUM.length]).join("");

let app: App | null = null;
export function adminReady() {
  return !!process.env.FIREBASE_SERVICE_ACCOUNT;
}
function getApp() {
  if (app) return app;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new HttpError(503, "서버 연결 설정이 아직 없어요.");
  const json = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
  app = getApps()[0] ?? initializeApp({ credential: cert(json) });
  return app;
}
export const db = (): Firestore => getFirestore(getApp());
export const adminAuth = () => getAuth(getApp());

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const storeRef = (id: string) => db().collection("stores").doc(id);
export const waitingsCol = (id: string) => storeRef(id).collection("waitings");
export const boardRef = (id: string) => storeRef(id).collection("public").doc("board");

/** 요청의 로그인 토큰 확인 → uid */
export async function requireUser(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "로그인이 필요해요.");
  try {
    const t = await adminAuth().verifyIdToken(token);
    return { uid: t.uid, email: t.email ?? "", name: (t.name as string) ?? "" };
  } catch {
    throw new HttpError(401, "로그인이 만료됐어요. 다시 로그인해 주세요.");
  }
}

export function memberRole(store: StoreDoc, uid: string) {
  return store.members?.[uid] ?? null;
}

type Today = (Waiting & { day?: string; phoneHash?: string })[];

/**
 * 매장 대기 트랜잭션: 매장 문서 + 오늘 대기 전체를 읽고, fn 결과에서 바뀐 문서만 쓰고, 공개 상황판을 다시 만든다.
 * Firestore 는 읽은 문서가 커밋 전에 바뀌면 자동 재시도하므로 동시 처리·동시 접수가 꼬이지 않는다.
 */
export async function storeTx<T>(
  storeId: string,
  fn: (ctx: { store: StoreDoc; today: Today; now: number }) => { list?: Today; store?: StoreDoc; result: T }
): Promise<T> {
  let notices: ReturnType<typeof planNotices> = [];
  let meta = { name: "", minutes: 5 };
  const result = await db().runTransaction(async (tx) => {
    const now = Date.now();
    const sSnap = await tx.get(storeRef(storeId));
    if (!sSnap.exists) throw new HttpError(404, "매장을 찾을 수 없어요.");
    const store = sSnap.data() as StoreDoc;
    store.settings = { ...DEFAULT_SETTINGS, ...store.settings };
    const scope = queueScope(store, now);
    const q = await tx.get(waitingsCol(storeId).where(scope.field, "==", scope.value));
    const today = q.docs.map((d) => ({ ...(d.data() as Waiting), id: d.id })) as Today;
    const out = fn({ store, today, now });
    const nextStore = out.store ?? store;
    notices = [];
    if (out.list) {
      const { final, changed } = settle(today, out.list, nextStore.settings, now);
      notices = planNotices(today, final);
      meta = { name: nextStore.settings.storeName, minutes: nextStore.settings.responseMinutes };
      for (const w of changed) tx.set(waitingsCol(storeId).doc(w.id), clean(w));
      tx.set(boardRef(storeId), buildBoard(nextStore.settings, final, now));
    }
    if (out.store) tx.set(storeRef(storeId), out.store);
    return out.result;
  });
  // 저장이 끝난 뒤에만 알림을 보낸다(트랜잭션 재시도 중 중복 발송 방지)
  if (notices.length) {
    const { deliverAll } = await import("./notify.ts");
    await deliverAll(storeId, meta.name, meta.minutes, notices);
  }
  return result;
}

/** Firestore 는 undefined 값을 저장하지 못한다 */
function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

export async function rebuildBoard(storeId: string, settings?: StoreSettings): Promise<Board> {
  return storeTx(storeId, ({ store, today }) => ({ list: today, store: settings ? { ...store, settings } : undefined, result: null as unknown as Board }));
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}
export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    const msg = (e as Error)?.message ?? "";
    // 순서 규칙 위반(이미 처리됨 등)은 409 로 알려 준다
    if ((e as { code?: number })?.code === 409) return json({ error: msg }, 409);
    console.error(e);
    return json({ error: "잠시 후 다시 시도해 주세요." }, 500);
  }
}

/** 직원 작업 기록(감사). 실패해도 본 작업은 막지 않는다 */
export async function audit(storeId: string, user: { uid: string; name: string; email: string }, action: string, detail = "") {
  await storeRef(storeId)
    .collection("audit")
    .add({ at: Date.now(), uid: user.uid, name: user.name || user.email || "직원", action, detail: detail.slice(0, 200) })
    .catch(() => {});
}
