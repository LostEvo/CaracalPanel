import { cookies } from "next/headers";
import { visibleServerTabs } from "@/lib/server-tabs";
import { resolveServerAccess, type ServerAccess } from "@/server/auth/server-access";
import { getCurrentSession, type CurrentSession } from "@/server/auth/session";
import { listSwitcherServers } from "@/server/services/server-switcher";
import { ServerSidebar } from "./server-sidebar";
import { LAST_SERVER_COOKIE } from "./sidebar-state";

async function accessFor(current: CurrentSession, shortId: string | undefined) {
  return shortId ? resolveServerAccess(current, shortId) : null;
}

/**
 * Server-Bereich der Seitenleiste auf jeder Seite: auf Server-Seiten der geöffnete Server, sonst der zuletzt
 * geöffnete (Cookie) oder der erste aus der Liste. So bleibt die Seitenleiste überall gleich aufgebaut. Ohne
 * Server bleibt der Bereich leer; Weiterleitungen und 404 übernimmt die Seite selbst.
 */
export async function ServerSidebarSlot({ shortId }: { shortId?: string }) {
  const current = await getCurrentSession();
  if (!current || current.session.mfaPending) {
    return null;
  }
  let access: ServerAccess | null = await accessFor(current, shortId);
  if (!access) {
    const remembered = (await cookies()).get(LAST_SERVER_COOKIE)?.value;
    access = remembered && remembered !== shortId ? await accessFor(current, remembered) : null;
  }
  const servers = await listSwitcherServers(current, access?.server.id ?? null);
  if (!access) {
    const first = servers[0];
    access = first ? await accessFor(current, first.shortId) : null;
  }
  if (!access) {
    return null;
  }
  return (
    <ServerSidebar
      current={{ shortId: access.server.shortId, name: access.server.name }}
      tabs={visibleServerTabs(access)}
      servers={servers}
    />
  );
}
