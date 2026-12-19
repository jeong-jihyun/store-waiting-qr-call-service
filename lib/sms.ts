// 매장 휴대폰의 문자 앱으로 손님에게 보낼 문자를 미리 채워 여는 주소(sms:)
// 비용 없이 매장 폰 요금제로 나가며, 직원이 문자 앱에서 '전송'만 누르면 된다.
import type { StoreSettings, Waiting } from "./queue.ts";
import { CALLING } from "./queue.ts";

export function smsText(w: Waiting, settings: StoreSettings) {
  const head = `[${settings.storeName}] ${w.number}번 고객님,`;
  if (CALLING.includes(w.status)) return `${head} 지금 입장해 주세요. ${settings.responseMinutes}분 안에 매장 입구로 와 주세요.`;
  if (w.status === "NOTIFIED") return `${head} 곧 차례예요. 매장 근처에서 기다려 주세요.`;
  return `${head} 대기 접수됐어요. 차례가 되면 다시 알려 드릴게요.`;
}

/** 아이폰은 sms:번호&body=, 안드로이드는 sms:번호?body= 형식을 쓴다 */
export function smsHref(w: Waiting, settings: StoreSettings) {
  if (!w.phone) return null;
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  return `sms:${w.phone}${ios ? "&" : "?"}body=${encodeURIComponent(smsText(w, settings))}`;
}
