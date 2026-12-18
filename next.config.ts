import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 보안 규칙 파일을 서버 함수에 함께 싣는다(설정 도우미에서 배포)
  outputFileTracingIncludes: { "/api/setup": ["./firestore.rules"] },
};
export default nextConfig;
