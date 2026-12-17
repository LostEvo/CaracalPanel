import { ServerSidebar } from "@/components/layout/server-sidebar";
import { listSwitcherServers } from "@/server/services/server-switcher";
import { resolveServerAccess } from "@/server/auth/server-access";
import { getCurrentSession } from "@/server/auth/session";
import { visibleServerTabs } from "@/lib/server-tabs";

/**
 * Server-Navigation in der Seitenleiste: Umschalter und Bereiche des geöffneten Servers. Ohne Zugriff bleibt
 * sie leer; Weiterleitungen und 404 übernimmt die Seite selbst.
 */
export default async function ServerSidebarSlot({ params }: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await params;
  const current = await getCurrentSession();
  if (!current || current.session.mfaPending) {
    return null;
  }
  const access = await resolveServerAccess(current, shortId);
  if (!access) {
    return null;
  }
  const servers = await listSwitcherServers(current, access);
  return (
    <ServerSidebar
      current={{ shortId: access.server.shortId, name: access.server.name }}
      tabs={visibleServerTabs(access)}
      servers={servers}
    />
  );
}
