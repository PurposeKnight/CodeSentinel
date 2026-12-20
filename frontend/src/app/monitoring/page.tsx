import HealthWorkspace from "@/components/HealthWorkspace";
import { serverApi } from "@/lib/server-api";
import type { User } from "@/lib/types";
export default async function MonitoringPage() {
  await serverApi<User>("/auth/me");
  return <HealthWorkspace />;
}
