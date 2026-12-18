"use client";
import { ScreenHead } from "@/components/ui.tsx";
import { useDemo } from "@/lib/demoStore.ts";
import { AcceptPanel } from "@/components/admin/AcceptPanel.tsx";
import { RulesPanel } from "@/components/admin/RulesPanel.tsx";
import { RecordsPanel } from "@/components/admin/RecordsPanel.tsx";

export default function AdminPage() {
  const s = useDemo();
  return (
    <main className="page wide">
      <ScreenHead title="관리자" sub={s?.settings.storeName} />
      <h2 className="section-title">접수·QR</h2>
      <AcceptPanel />
      <h2 className="section-title">오늘 기록</h2>
      <RecordsPanel />
      <h2 className="section-title">설정</h2>
      <RulesPanel />
    </main>
  );
}
