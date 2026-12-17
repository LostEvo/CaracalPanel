import type { ServerPermission } from "@gsp/shared";

export type ServerTabId =
  | "overview"
  | "files"
  | "logs"
  | "backups"
  | "databases"
  | "schedules"
  | "github"
  | "notifications"
  | "startup"
  | "users"
  | "activity"
  | "manage";

interface ServerTab {
  id: ServerTabId;
  /** Pfad unter /servers/<shortId>; leer für die Übersicht */
  segment: string;
  /** Benötigtes Recht; null: immer sichtbar */
  permission: ServerPermission | null;
  /** auch Unterseiten markieren den Tab als aktiv */
  prefix: boolean;
}

/** Bereiche eines Servers in der Reihenfolge der Navigation. */
export const SERVER_TABS: readonly ServerTab[] = [
  { id: "overview", segment: "", permission: null, prefix: false },
  { id: "files", segment: "files", permission: "file.read", prefix: true },
  { id: "logs", segment: "logs", permission: "logs.read", prefix: false },
  { id: "backups", segment: "backups", permission: "backup.read", prefix: false },
  { id: "databases", segment: "databases", permission: "database.read", prefix: false },
  { id: "schedules", segment: "schedules", permission: "schedule.read", prefix: true },
  { id: "github", segment: "github", permission: "github.read", prefix: false },
  { id: "notifications", segment: "notifications", permission: "notification.read", prefix: true },
  { id: "startup", segment: "startup", permission: "startup.read", prefix: false },
  { id: "users", segment: "users", permission: "user.read", prefix: true },
  { id: "activity", segment: "activity", permission: "activity.read", prefix: false },
  { id: "manage", segment: "manage", permission: "settings.reinstall", prefix: false },
];

/** Sichtbare Bereiche für Rolle und Rechte; Sub-User sehen ihre eigenen Rechte immer unter „Nutzer“. */
export function visibleServerTabs(access: {
  role: "owner" | "admin" | "subuser";
  permissions: readonly ServerPermission[];
}): ServerTabId[] {
  return SERVER_TABS.filter(
    (tab) =>
      tab.permission === null ||
      access.permissions.includes(tab.permission) ||
      (tab.id === "users" && access.role === "subuser"),
  ).map((tab) => tab.id);
}

export function serverTabHref(shortId: string, tab: ServerTabId): string {
  const segment = SERVER_TABS.find((entry) => entry.id === tab)?.segment ?? "";
  return segment === "" ? `/servers/${shortId}` : `/servers/${shortId}/${segment}`;
}

/** Aktiver Bereich zu einem Pfad unter /servers/<shortId>; null außerhalb. */
export function activeServerTab(pathname: string, shortId: string): ServerTabId | null {
  const base = `/servers/${shortId}`;
  if (pathname === base) {
    return "overview";
  }
  if (!pathname.startsWith(`${base}/`)) {
    return null;
  }
  const rest = pathname.slice(base.length + 1);
  const [segment = "", ...deeper] = rest.split("/");
  const tab = SERVER_TABS.find((entry) => entry.segment === segment && entry.segment !== "");
  if (!tab || (deeper.length > 0 && !tab.prefix)) {
    return null;
  }
  return tab.id;
}
