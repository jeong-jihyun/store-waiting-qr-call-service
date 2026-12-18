import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastHost } from "@/components/ui.tsx";

export const metadata: Metadata = {
  title: "곧차례 · 매장 QR 웨이팅",
  description: "줄 서지 않고 차례를 기다리는 매장 QR 웨이팅 접수·호출 서비스",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#24513d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        {children}
        <ToastHost />
      </body>
    </html>
  );
}
