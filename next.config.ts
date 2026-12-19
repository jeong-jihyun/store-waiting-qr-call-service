import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["web-push"],
  // 보안 규칙 파일을 서버 함수에 함께 싣는다(설정 도우미에서 배포)
  outputFileTracingIncludes: { "/api/setup": ["./firestore.rules"] },
  // 구글 로그인 처리 페이지를 우리 주소로 대신 열어 준다(휴대폰 브라우저의 교차 사이트 저장 차단 때문에 '튕김' 방지)
  async rewrites() {
    return [
      { source: "/__/auth/:path*", destination: "https://nextcall-waiting.firebaseapp.com/__/auth/:path*" },
      { source: "/__/firebase/:path*", destination: "https://nextcall-waiting.firebaseapp.com/__/firebase/:path*" },
    ];
  },
};
export default nextConfig;
