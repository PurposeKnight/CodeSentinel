import type { Metadata } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { serverApi } from "@/lib/server-api";
import type { Config, User } from "@/lib/types";
export const metadata: Metadata = {
  title: "CodeSentinel ? Your pull request co-pilot",
  description:
    "Understand the risks in every pull request. Security scans, code reviews, and clear release decisions in one workspace.",
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, config] = await Promise.all([
    serverApi<User>("/auth/me", false).catch(() => null),
    serverApi<Config>("/config", false).catch(() => null),
  ]);
  return (
    <html lang="en">
      <body>
        <AppShell user={user} config={config}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
