import "server-only";
import { hasPermission } from "@gsp/shared";
import { db } from "../db";
import { serverPermissionsFor } from "../auth/server-access";
import type { CurrentSession } from "../auth/session";
import { visibleServerTabs, type ServerTabId } from "@/lib/server-tabs";

export interface SwitcherServer {
  shortId: string;
  name: string;
  /** Bereiche, die der Nutzer auf diesem Server sieht (zum Beibehalten des Bereichs beim Wechseln) */
  tabs: ServerTabId[];
}

const SWITCHER_LIMIT = 500;

/**
 * Server für den Umschalter, alphabetisch: eigene und geteilte, für Admins mit Leserecht alle. Der gerade
 * geöffnete Server (`currentServerId`) ist immer dabei.
 */
export async function listSwitcherServers(
  current: CurrentSession,
  currentServerId: string | null,
): Promise<SwitcherServer[]> {
  const userId = current.user.id;
  // Admins mit Leserecht öffnen ohnehin jeden Server, also finden sie auch jeden im Umschalter
  const seesAll = hasPermission(current.adminPermissions, "servers.read");
  const rows = await db().server.findMany({
    where: seesAll
      ? {}
      : {
          OR: [
            { ownerId: userId },
            { subusers: { some: { userId } } },
            ...(currentServerId ? [{ id: currentServerId }] : []),
          ],
        },
    orderBy: { name: "asc" },
    take: SWITCHER_LIMIT,
    select: {
      shortId: true,
      name: true,
      ownerId: true,
      subusers: { where: { userId }, select: { permissions: true } },
    },
  });
  return rows.flatMap((row) => {
    const resolved = serverPermissionsFor({
      userId,
      adminPermissions: current.adminPermissions,
      ownerId: row.ownerId,
      subuserPermissions: row.subusers[0] ? row.subusers[0].permissions : null,
    });
    return resolved ? [{ shortId: row.shortId, name: row.name, tabs: visibleServerTabs(resolved) }] : [];
  });
}
