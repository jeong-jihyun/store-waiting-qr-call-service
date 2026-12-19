"use client";
import { useState } from "react";
import { ScreenHead } from "@/components/ui.tsx";
import { deviceOnline, selectStore, useDemo, useNow } from "@/lib/data.ts";
import { AcceptPanel } from "@/components/admin/AcceptPanel.tsx";
import { RulesPanel } from "@/components/admin/RulesPanel.tsx";
import { RecordsPanel } from "@/components/admin/RecordsPanel.tsx";
import { StoresPanel } from "@/components/admin/StoresPanel.tsx";
import { PeoplePanel } from "@/components/admin/PeoplePanel.tsx";
import { IncidentPanel } from "@/components/admin/IncidentPanel.tsx";
import { DashboardPanel } from "@/components/admin/DashboardPanel.tsx";
import { MediaPanel } from "@/components/admin/MediaPanel.tsx";

const TABS = [
  { key: "dash", label: "대시보드" },
  { key: "biz", label: "영업" },
  { key: "records", label: "오늘 기록" },
  { key: "tv", label: "TV 화면" },
  { key: "stores", label: "매장" },
  { key: "people", label: "직원·기기" },
  { key: "incident", label: "장애 대응" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default function AdminPage() {
  const s = useDemo();
  const now = useNow(30000);
  const [tab, setTab] = useState<Tab>("dash");
  if (!s) return null;
  const issues =
    s.all.errors.filter((e) => e.storeId === s.storeId && !e.resolved).length +
    s.all.devices.filter((d) => d.storeId === s.storeId && !deviceOnline(d, now)).length;

  return (
    <main className="page wide">
      <ScreenHead
        title="관리자"
        right={
          <select className="input" style={{ width: "auto", maxWidth: 220, height: 44 }} value={s.storeId} onChange={(e) => selectStore(e.target.value)} aria-label="관리할 매장">
            {s.all.stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.settings.storeName}
              </option>
            ))}
          </select>
        }
      />
      <nav className="tabs" role="tablist" aria-label="관리 메뉴">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key === "incident" && issues > 0 && <span className="badge num">{issues}</span>}
          </button>
        ))}
      </nav>
      {tab === "dash" && <DashboardPanel />}
      {tab === "biz" && (
        <div className="stack" key={s.storeId}>
          <AcceptPanel />
          <RulesPanel />
        </div>
      )}
      {tab === "records" && <RecordsPanel />}
      {tab === "tv" && <MediaPanel key={s.storeId} />}
      {tab === "stores" && <StoresPanel />}
      {tab === "people" && <PeoplePanel />}
      {tab === "incident" && <IncidentPanel />}
    </main>
  );
}
