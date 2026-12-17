import { ServerSidebarSlot } from "@/components/layout/server-sidebar-slot";

/** Server-Seiten: Bereiche des geöffneten Servers. */
export default async function SidebarServer({ params }: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await params;
  return <ServerSidebarSlot shortId={shortId} />;
}
