// 매장·직원 관리(관리자): 매장 만들기·설정·삭제, 직원 초대·중지, 초대 코드로 합류, 비상 조치
import { FieldValue } from "firebase-admin/firestore";
import { HttpError, audit, db, handle, json, memberRole, rebuildBoard, requireUser, storeRef, storeTx, token, waitingsCol } from "@/lib/server/admin.ts";
import { DEFAULT_SETTINGS, FINISHED, StoreSettings, queueOrder, cleanMedia } from "@/lib/queue.ts";
import { StoreDoc, kstDay, queueScope } from "@/lib/server/ops.ts";

const NUM_KEYS = ["maxQueue", "notifyAhead", "responseMinutes", "deferLimit", "deferSteps", "defaultTurnMinutes"] as const;

/** 관리자가 보낸 설정값을 안전한 범위로 정리 */
function cleanSettings(cur: StoreSettings, p: Partial<StoreSettings>): StoreSettings {
  const out = { ...cur };
  if (typeof p.storeName === "string" && p.storeName.trim()) out.storeName = p.storeName.trim().slice(0, 30);
  for (const k of ["openTime", "closeTime"] as const) if (typeof p[k] === "string" && /^\d{2}:\d{2}$/.test(p[k]!)) out[k] = p[k]!;
  for (const k of NUM_KEYS) if (typeof p[k] === "number" && Number.isFinite(p[k])) out[k] = Math.max(0, Math.min(200, Math.round(p[k]!)));
  if (p.accept && ["OPEN", "PAUSED", "CLOSED"].includes(p.accept)) out.accept = p.accept;
  if (p.media !== undefined) out.media = cleanMedia(p.media, cur.media);
  if (typeof p.open24h === "boolean") out.open24h = p.open24h;
  if (Array.isArray(p.closedDays)) out.closedDays = [...new Set(p.closedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return out;
}

async function loadStore(id: string) {
  const s = await storeRef(id).get();
  if (!s.exists) throw new HttpError(404, "매장을 찾을 수 없어요.");
  return s.data() as StoreDoc;
}
async function requireManager(id: string, uid: string) {
  const st = await loadStore(id);
  if (memberRole(st, uid) !== "MANAGER") throw new HttpError(403, "매장 관리자만 할 수 있어요.");
  return st;
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const b = await req.json().catch(() => ({}));
    const op = String(b.op ?? "");
    const storeId = String(b.storeId ?? "");
    const now = Date.now();

    switch (op) {
      case "create": {
        const name = String(b.name ?? "").trim().slice(0, 30);
        if (!name) throw new HttpError(400, "매장 이름을 입력해 주세요.");
        const ref = db().collection("stores").doc();
        const doc: StoreDoc = { settings: { ...DEFAULT_SETTINGS, storeName: name, accept: "PAUSED" }, nextNumber: 1, day: kstDay(now), ownerUid: user.uid, members: { [user.uid]: "MANAGER" }, createdAt: now };
        await ref.set(doc);
        await ref.collection("staff").doc(user.uid).set({ name: user.name || user.email, role: "MANAGER", active: true, uid: user.uid, inviteCode: "", createdAt: now });
        await rebuildBoard(ref.id);
        await audit(ref.id, user, "매장 만들기", name);
        return json({ storeId: ref.id });
      }
      case "settings": {
        const st = await requireManager(storeId, user.uid);
        const before = { ...DEFAULT_SETTINGS, ...st.settings };
        const after = cleanSettings(before, b.settings ?? {});
        if (after.open24h && !before.open24h) {
          // 24시간으로 바꾸면 지금 남은 대기를 새 묶음으로 옮겨 이어 간다
          const session = `s${now}`;
          await storeTx(storeId, ({ store, today }) => ({ list: today.map((w) => ({ ...w, session })), store: { ...store, settings: after, session }, result: null }));
        } else await rebuildBoard(storeId, after);
        const changed = (Object.keys(after) as (keyof StoreSettings)[]).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
        if (changed.length) await audit(storeId, user, "설정 변경", changed.map((k) => `${k}: ${JSON.stringify(before[k])}→${JSON.stringify(after[k])}`).join(", "));
        return json({ ok: true });
      }
      case "delete": {
        const st = await requireManager(storeId, user.uid);
        if (st.ownerUid !== user.uid) throw new HttpError(403, "매장을 만든 사람만 삭제할 수 있어요.");
        const scope = queueScope(st, now);
        const active = await waitingsCol(storeId).where(scope.field, "==", scope.value).get();
        if (active.docs.some((d) => !FINISHED.includes(d.data().status))) throw new HttpError(409, "진행 중인 대기가 있어 삭제할 수 없어요.");
        await db().recursiveDelete(storeRef(storeId));
        return json({ ok: true });
      }
      case "invite": {
        await requireManager(storeId, user.uid);
        const name = String(b.name ?? "").trim().slice(0, 20);
        const role = b.role === "MANAGER" ? "MANAGER" : "STAFF";
        if (!name) throw new HttpError(400, "직원 이름을 입력해 주세요.");
        const code = token(6);
        await db().collection("invites").doc(code).set({ storeId, role, name, createdAt: now });
        await storeRef(storeId).collection("staff").doc(code).set({ name, role, active: true, uid: "", inviteCode: code, createdAt: now });
        await audit(storeId, user, "직원 초대", `${name}(${role === "MANAGER" ? "관리자" : "직원"})`);
        return json({ code });
      }
      case "joinByCode": {
        // 직원이 로그인 후 초대 코드 입력 → 매장 직원으로 연결
        const code = String(b.code ?? "").toUpperCase().trim();
        const r = await db().runTransaction(async (tx) => {
          const inv = await tx.get(db().collection("invites").doc(code));
          if (!inv.exists) throw new HttpError(404, "초대 코드를 찾을 수 없어요.");
          const { storeId: sid, role, name } = inv.data() as { storeId: string; role: "MANAGER" | "STAFF"; name: string };
          tx.update(storeRef(sid), { [`members.${user.uid}`]: role });
          tx.set(storeRef(sid).collection("staff").doc(code), { uid: user.uid, email: user.email, linkedAt: now, name, role, active: true }, { merge: true });
          tx.delete(inv.ref);
          return sid;
        });
        await audit(r, user, "초대 코드로 합류", user.email);
        return json({ storeId: r });
      }
      case "staffActive": {
        await requireManager(storeId, user.uid);
        const ref = storeRef(storeId).collection("staff").doc(String(b.staffId));
        const s = await ref.get();
        if (!s.exists) throw new HttpError(404, "직원을 찾을 수 없어요.");
        const { uid, role } = s.data() as { uid: string; role: string };
        if (uid === user.uid) throw new HttpError(409, "본인은 중지할 수 없어요.");
        await ref.update({ active: !!b.active });
        if (uid) await storeRef(storeId).update({ [`members.${uid}`]: b.active ? role : FieldValue.delete() });
        await audit(storeId, user, b.active ? "직원 다시 사용" : "직원 중지", String((s.data() as { name?: string }).name ?? ""));
        return json({ ok: true });
      }
      case "reissue": {
        await requireManager(storeId, user.uid);
        const ref = storeRef(storeId).collection("staff").doc(String(b.staffId));
        const s = await ref.get();
        const d = s.data() as { uid: string; name: string; role: string } | undefined;
        if (!d || d.uid) throw new HttpError(409, "이미 연결된 직원은 코드를 다시 만들 필요가 없어요.");
        const code = token(6);
        await db().collection("invites").doc(String(b.staffId)).delete().catch(() => {});
        await db().collection("invites").doc(code).set({ storeId, role: d.role, name: d.name, createdAt: now });
        await storeRef(storeId).collection("staff").doc(code).set({ ...d, inviteCode: code, active: true, createdAt: now });
        await ref.delete();
        await audit(storeId, user, "초대 코드 재발급", d.name);
        return json({ code });
      }
      case "repair": {
        await requireManager(storeId, user.uid);
        const r = await storeTx(storeId, ({ store, today }) => {
          const order = queueOrder(today);
          const keys = new Map(order.map((w, i) => [w.id, (i + 1) * 1000]));
          const nums = today.map((w) => w.number);
          const max = Math.max(0, ...nums);
          return {
            list: today.map((w) => (keys.has(w.id) ? { ...w, sortKey: keys.get(w.id)! } : w)),
            store: store.nextNumber <= max ? { ...store, nextNumber: max + 1 } : undefined,
            result: { reordered: order.length, duplicates: nums.length - new Set(nums).size },
          };
        });
        await audit(storeId, user, "대기열 복구", `순서 ${r.reordered}팀 정리, 중복 번호 ${r.duplicates}건`);
        return json(r);
      }
      case "resetNumbering": {
        await requireManager(storeId, user.uid);
        await storeTx(storeId, ({ store, today }) => {
          if (today.some((w) => !FINISHED.includes(w.status))) throw new HttpError(409, "진행 중인 대기가 있어 번호를 다시 시작할 수 없어요.");
          // 24시간 매장은 새 번호 묶음을 시작(끝난 대기는 목록에서 빠지고 기록에는 남음)
          return { store: { ...store, nextNumber: 1, ...(store.settings.open24h ? { session: `s${now}` } : {}) }, result: null };
        });
        await rebuildBoard(storeId);
        await audit(storeId, user, "번호 다시 시작");
        return json({ ok: true });
      }
      case "pauseAll": {
        const snap = await db().collection("stores").where(`members.${user.uid}`, "==", "MANAGER").get();
        for (const d of snap.docs) {
          await rebuildBoard(d.id, { ...DEFAULT_SETTINGS, ...(d.data() as StoreDoc).settings, accept: "PAUSED" });
          await audit(d.id, user, "비상: 전체 접수 중지");
        }
        return json({ count: snap.size });
      }
      default:
        throw new HttpError(400, "알 수 없는 요청이에요.");
    }
  });
}
