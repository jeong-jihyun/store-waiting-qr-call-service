// 지금 쓸 수 있는 로그인 방식(설정된 것만 버튼을 보여 줌)
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ kakao: !!process.env.KAKAO_REST_KEY, naver: !!process.env.NAVER_CLIENT_ID }, { headers: { "cache-control": "no-store" } });
}
