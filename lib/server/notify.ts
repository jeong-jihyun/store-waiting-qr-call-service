// 알림 보내기(서버 전용): 웹 푸시(무료) + 문자/알림톡 자리(테스트 모드). 결과는 발송 기록에 남긴다.
import "server-only";
import * as webpushNs from "web-push";
// 공통JS 모듈이라 환경에 따라 default 로 감싸져 올 수 있음
const webpush = ((webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs) as typeof webpushNs;
import { FieldValue } from "firebase-admin/firestore";
import type { Waiting } from "../queue.ts";
import { NOTICE_LABEL, NoticeKind, noticeText } from "./notify-plan.ts";
import { storeRef, waitingsCol } from "./admin.ts";

export type Channel = "PUSH" | "SMS";

let ready = false;
function initPush() {
  if (ready) return !!process.env.VAPID_PRIVATE_KEY;
  ready = true;
  const pub = process.env.NEXT_PUBLIC_VAPID_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails("mailto:noreply@nextcall-waiting.vercel.app", pub, priv);
  return true;
}

/** 문자·알림톡 어댑터 자리 — 업체 계약 전까지 실제로 보내지 않고 기록만 남긴다 */
async function sendSmsTestMode(): Promise<{ ok: boolean; detail: string }> {
  return { ok: true, detail: "테스트 모드 · 실제 발송 안 함" };
}

async function sendPush(storeId: string, w: Waiting, title: string, body: string) {
  if (!w.pushSub) return { ok: false, detail: "알림 허용 안 함(화면 표시로 대체)", skip: true };
  if (!initPush()) return { ok: false, detail: "서버 알림 키 없음" };
  const url = `/guest?s=${storeId}&t=${w.id}`;
  try {
    await webpush.sendNotification(w.pushSub, JSON.stringify({ title, body, url, tag: `nc-${w.id}` }), { TTL: 600, urgency: "high" });
    return { ok: true, detail: "전송됨" };
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode ?? 0;
    if (code === 404 || code === 410) {
      await waitingsCol(storeId).doc(w.id).update({ pushSub: FieldValue.delete() }).catch(() => {});
      return { ok: false, detail: "구독 만료(손님이 알림을 끔)" };
    }
    return { ok: false, detail: `전송 실패(${code || "네트워크"})` };
  }
}

/** 한 손님에게 한 종류 알림을 보내고 기록한다 */
export async function deliver(storeId: string, storeName: string, responseMinutes: number, w: Waiting, kind: NoticeKind, channels: Channel[] = ["PUSH", "SMS"]) {
  const { title, body } = noticeText(kind, w.number, storeName, responseMinutes);
  const logs = storeRef(storeId).collection("notifications");
  for (const ch of channels) {
    if (ch === "SMS" && (!w.notifyConsent || !w.phoneLast4)) continue;
    const r = ch === "PUSH" ? await sendPush(storeId, w, title, body) : await sendSmsTestMode();
    if ("skip" in r && r.skip) continue;
    await logs.add({ at: Date.now(), waitingId: w.id, number: w.number, kind, kindLabel: NOTICE_LABEL[kind], channel: ch, ok: r.ok, detail: r.detail, retried: false });
    if (!r.ok && ch === "PUSH" && !r.detail.startsWith("구독 만료"))
      await storeRef(storeId).collection("errors").add({ kind: "NOTIFY", message: `${w.number}번 ${NOTICE_LABEL[kind]} 알림 ${r.detail} — 화면 표시로 대체됨`, at: Date.now(), resolved: false });
  }
}

export async function deliverAll(storeId: string, storeName: string, responseMinutes: number, list: { w: Waiting; kind: NoticeKind }[]) {
  await Promise.all(list.map((x) => deliver(storeId, storeName, responseMinutes, x.w, x.kind).catch((e) => console.error("notify", e))));
}
