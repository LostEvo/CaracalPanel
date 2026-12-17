import { ServerSidebarSlot } from "@/components/layout/server-sidebar-slot";

/**
 * Alle übrigen Seiten (Konto, Administration …) zeigen den zuletzt geöffneten Server. Die Seite muss es geben:
 * ohne sie behielte der Slot bei Navigation im Browser den Inhalt der vorigen Seite.
 */
export default function SidebarOther() {
  return <ServerSidebarSlot />;
}
