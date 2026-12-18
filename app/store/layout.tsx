import { StaffGate } from "@/components/StaffGate.tsx";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StaffGate>{children}</StaffGate>;
}
