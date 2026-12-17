import type { Route } from "next";
import type { LucideIcon } from "lucide-react";
import {
  ActivityIcon,
  ArchiveIcon,
  BellIcon,
  BoxesIcon,
  CircleFadingArrowUpIcon,
  DatabaseIcon,
  EggIcon,
  HistoryIcon,
  ImportIcon,
  HouseIcon,
  MailPlusIcon,
  MapPinIcon,
  ServerIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import type { AdminPermission } from "@gsp/shared";

export type NavLabelKey =
  | "dashboard"
  | "status"
  | "adminServers"
  | "nodes"
  | "backupTargets"
  | "databaseHosts"
  | "notifications"
  | "locations"
  | "eggs"
  | "users"
  | "roles"
  | "invites"
  | "settings"
  | "activity"
  | "import"
  | "updates";

export interface NavItem {
  id: string;
  href: Route;
  /** Schlüssel unter "nav.items" in messages/*.json */
  labelKey: NavLabelKey;
  icon: LucideIcon;
  /** "prefix": aktiv auch auf Unterseiten */
  match: "exact" | "prefix";
  /** Benötigtes Admin-Recht; ohne Angabe sieht jeder angemeldete Nutzer den Eintrag. */
  permission?: AdminPermission;
}

export interface NavSection {
  id: string;
  /** Überschrift unter "nav.sections"; ohne Angabe steht die Rubrik ohne Überschrift ganz oben */
  labelKey?: "admin";
  /** Rubrik lässt sich ein- und ausklappen (Zustand im Cookie) */
  collapsible?: boolean;
  items: NavItem[];
}

/**
 * Navigation der Seitenleiste: oben das Dashboard, darunter (aus dem Slot @sidebar) der Server-Bereich, dann
 * die Administration. Sichtbarkeit wird serverseitig über `visibleNavItemIds` bestimmt; das Konto erreicht man
 * über das Benutzermenü unten.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "main",
    items: [{ id: "dashboard", href: "/", labelKey: "dashboard", icon: HouseIcon, match: "exact" }],
  },
  {
    id: "admin",
    labelKey: "admin",
    collapsible: true,
    items: [
      {
        id: "admin.status",
        href: "/admin/status",
        labelKey: "status",
        icon: ActivityIcon,
        match: "prefix",
        permission: "overview.read",
      },
      {
        id: "admin.servers",
        href: "/admin/servers",
        labelKey: "adminServers",
        icon: BoxesIcon,
        match: "prefix",
        permission: "servers.read",
      },
      {
        id: "admin.nodes",
        href: "/admin/nodes",
        labelKey: "nodes",
        icon: ServerIcon,
        match: "prefix",
        permission: "nodes.read",
      },
      {
        id: "admin.backupTargets",
        href: "/admin/backup-targets",
        labelKey: "backupTargets",
        icon: ArchiveIcon,
        match: "prefix",
        permission: "backup-targets.manage",
      },
      {
        id: "admin.databaseHosts",
        href: "/admin/database-hosts",
        labelKey: "databaseHosts",
        icon: DatabaseIcon,
        match: "prefix",
        permission: "database-hosts.manage",
      },
      {
        id: "admin.notifications",
        href: "/admin/notifications",
        labelKey: "notifications",
        icon: BellIcon,
        match: "prefix",
        permission: "notifications.manage",
      },
      {
        id: "admin.locations",
        href: "/admin/locations",
        labelKey: "locations",
        icon: MapPinIcon,
        match: "prefix",
        permission: "locations.manage",
      },
      {
        id: "admin.eggs",
        href: "/admin/eggs",
        labelKey: "eggs",
        icon: EggIcon,
        match: "prefix",
        permission: "eggs.read",
      },
      {
        id: "admin.users",
        href: "/admin/users",
        labelKey: "users",
        icon: UsersIcon,
        match: "prefix",
        permission: "users.read",
      },
      {
        id: "admin.roles",
        href: "/admin/roles",
        labelKey: "roles",
        icon: ShieldCheckIcon,
        match: "prefix",
        permission: "roles.manage",
      },
      {
        id: "admin.invites",
        href: "/admin/invites",
        labelKey: "invites",
        icon: MailPlusIcon,
        match: "prefix",
        permission: "users.manage",
      },
      {
        id: "admin.import",
        href: "/admin/import",
        labelKey: "import",
        icon: ImportIcon,
        match: "prefix",
        permission: "import.run",
      },
      {
        id: "admin.activity",
        href: "/admin/activity",
        labelKey: "activity",
        icon: HistoryIcon,
        match: "prefix",
        permission: "activity.read",
      },
      {
        id: "admin.updates",
        href: "/admin/updates",
        labelKey: "updates",
        icon: CircleFadingArrowUpIcon,
        match: "prefix",
        permission: "system.update",
      },
      {
        id: "admin.settings",
        href: "/admin/settings",
        labelKey: "settings",
        icon: SettingsIcon,
        match: "prefix",
        permission: "settings.manage",
      },
    ],
  },
];

export function visibleNavItemIds(adminPermissions: readonly AdminPermission[]): string[] {
  return NAV_SECTIONS.flatMap((section) =>
    section.items
      .filter((item) => item.permission === undefined || adminPermissions.includes(item.permission))
      .map((item) => item.id),
  );
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.match === "exact") {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
