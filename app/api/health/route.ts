import { adminReady, json } from "@/lib/server/admin.ts";
export async function GET() {
  return json({ server: adminReady(), live: process.env.NEXT_PUBLIC_DATA_MODE === "live" });
}
