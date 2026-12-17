import { ServerSidebarSlot } from "@/components/layout/server-sidebar-slot";

/** Beim direkten Aufruf einer Seite ohne eigene Slot-Seite: zuletzt geöffneter Server. */
export default function SidebarDefault() {
  return <ServerSidebarSlot />;
}
