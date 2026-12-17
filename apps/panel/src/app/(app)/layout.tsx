import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/server/auth/guards";

/**
 * Rahmen für alle angemeldeten Seiten. Der Layout-Guard ist großzügig (fehlende 2FA-Einrichtung erlaubt),
 * damit die Sicherheitsseite erreichbar bleibt; jede Seite prüft ihre Anforderungen selbst streng. Der Slot
 * `sidebar` liefert auf Server-Seiten Umschalter und Bereiche für die Seitenleiste.
 */
export default async function AppLayout({ children, sidebar }: { children: ReactNode; sidebar: ReactNode }) {
  const current = await requireUser({ allowMissingTwoFactor: true });
  return (
    <AppShell current={current} serverNav={sidebar}>
      {children}
    </AppShell>
  );
}
