// 카카오·네이버 로그인: 우리 서버가 OAuth 를 처리하고 Firebase 맞춤 토큰을 만들어 넘긴다.
// GET /api/auth/kakao  → 카카오 로그인 화면으로 이동
// GET /api/auth/kakao?code=… → 돌아온 뒤 사용자 확인 → /auth/done#t=맞춤토큰
import { randomBytes } from "node:crypto";
import { adminAuth } from "@/lib/server/admin.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type P = "kakao" | "naver";
const CFG = {
  kakao: {
    id: () => process.env.KAKAO_REST_KEY ?? "",
    secret: () => process.env.KAKAO_CLIENT_SECRET ?? "",
    authorize: "https://kauth.kakao.com/oauth/authorize",
    token: "https://kauth.kakao.com/oauth/token",
    me: "https://kapi.kakao.com/v2/user/me",
  },
  naver: {
    id: () => process.env.NAVER_CLIENT_ID ?? "",
    secret: () => process.env.NAVER_CLIENT_SECRET ?? "",
    authorize: "https://nid.naver.com/oauth2.0/authorize",
    token: "https://nid.naver.com/oauth2.0/token",
    me: "https://openapi.naver.com/v1/nid/me",
  },
} as const;

const fail = (origin: string, msg: string) => Response.redirect(`${origin}/auth/done#e=${encodeURIComponent(msg)}`, 302);

export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const u = new URL(req.url);
  const origin = u.origin;
  if (provider !== "kakao" && provider !== "naver") return new Response("not found", { status: 404 });
  const p = provider as P;
  const c = CFG[p];
  const label = p === "kakao" ? "카카오" : "네이버";
  if (!c.id()) return fail(origin, `${label} 로그인이 아직 설정되지 않았어요.`);
  const redirectUri = `${origin}/api/auth/${p}`;
  const code = u.searchParams.get("code");

  // 1) 로그인 시작
  if (!code) {
    if (u.searchParams.get("error")) return fail(origin, `${label} 로그인을 취소했어요.`);
    const state = randomBytes(16).toString("hex");
    const next = (u.searchParams.get("next") ?? "/store").replace(/[^\w/\-?=&]/g, "").slice(0, 80) || "/store";
    const q = new URLSearchParams({ response_type: "code", client_id: c.id(), redirect_uri: redirectUri, state });
    return new Response(null, {
      status: 302,
      headers: [
        ["location", `${c.authorize}?${q}`],
        ["set-cookie", `nc_oauth=${state}.${encodeURIComponent(next.startsWith("/") ? next : "/store")}; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`],
      ],
    });
  }

  // 2) 돌아옴: state 확인(다른 사이트가 끼어드는 것 방지)
  const cookie = (req.headers.get("cookie") ?? "").split(/;\s*/).find((x) => x.startsWith("nc_oauth="))?.slice(9) ?? "";
  const [state, nextEnc] = cookie.split(".");
  if (!state || state !== u.searchParams.get("state")) return fail(origin, "로그인 시간이 지났어요. 다시 시도해 주세요.");
  const next = decodeURIComponent(nextEnc || "%2Fstore");
  try {
    const body = new URLSearchParams({ grant_type: "authorization_code", client_id: c.id(), redirect_uri: redirectUri, code, state });
    if (c.secret()) body.set("client_secret", c.secret());
    const tr = await fetch(c.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body });
    const tj = (await tr.json()) as { access_token?: string; error_description?: string };
    if (!tj.access_token) throw new Error(tj.error_description || "토큰을 받지 못했어요");
    const mr = await fetch(c.me, { headers: { authorization: `Bearer ${tj.access_token}` } });
    const mj = (await mr.json()) as Record<string, unknown>;
    let id = "";
    let name = "";
    if (p === "kakao") {
      id = String(mj.id ?? "");
      const acc = (mj.kakao_account ?? {}) as { profile?: { nickname?: string } };
      name = acc.profile?.nickname ?? ((mj.properties as { nickname?: string } | undefined)?.nickname ?? "");
    } else {
      const r = (mj.response ?? {}) as { id?: string; name?: string; nickname?: string; email?: string };
      id = r.id ?? "";
      name = r.name || r.nickname || r.email || "";
    }
    if (!id) throw new Error("사용자 정보를 받지 못했어요");
    const uid = `${p}:${id}`;
    const displayName = `${name || label + " 사용자"} (${label})`.slice(0, 60);
    // 계정이 없으면 만들고, 이름은 최신으로(이메일은 구글 계정과 겹칠 수 있어 넣지 않음)
    await adminAuth()
      .updateUser(uid, { displayName })
      .catch(() => adminAuth().createUser({ uid, displayName }));
    const token = await adminAuth().createCustomToken(uid, { provider: p });
    return new Response(null, {
      status: 302,
      headers: [
        ["location", `${origin}/auth/done#t=${encodeURIComponent(token)}&n=${encodeURIComponent(next)}`],
        ["set-cookie", "nc_oauth=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0"],
      ],
    });
  } catch (e) {
    console.error(`${p} login`, (e as Error).message);
    return fail(origin, `${label} 로그인 중 문제가 생겼어요. 다시 시도해 주세요.`);
  }
}
