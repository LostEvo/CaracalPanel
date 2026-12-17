import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRightIcon, ServerIcon } from "lucide-react";
import { formatAddress, nodeState } from "@gsp/shared";
import { ServerDashboard, type DashboardServer } from "@/components/dashboard/server-dashboard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { hasAdminPermission, requireUser } from "@/server/auth/guards";
import { db } from "@/server/db";
import { requestTime } from "@/server/request";

export const dynamic = "force-dynamic";

const DASHBOARD_LIMIT = 200;
/** Nodes auf der Startseite; Probleme zuerst, der Rest steht unter Administration → Nodes */
const NODE_PREVIEW = 6;
const NODE_ORDER = { offline: 0, never: 1, online: 2 } as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

/** Startseite: Kennzahlen und eigene Server, für Admins zusätzlich der Zustand der Nodes. */
export default async function DashboardPage() {
  const current = await requireUser();
  const seesNodes = hasAdminPermission(current, "nodes.read");
  // Admins mit Leserecht öffnen jeden Server, also sehen sie hier auch alle (wie im Umschalter)
  const seesAll = hasAdminPermission(current, "servers.read");
  const userId = current.user.id;
  const [t, tn, servers, nodes] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("admin.nodes.states"),
    db().server.findMany({
      where: seesAll ? {} : { OR: [{ ownerId: userId }, { subusers: { some: { userId } } }] },
      orderBy: { name: "asc" },
      take: DASHBOARD_LIMIT,
      select: {
        shortId: true,
        name: true,
        status: true,
        ownerId: true,
        allocation: { select: { ip: true, ipAlias: true, port: true } },
        egg: { select: { name: true } },
        node: { select: { name: true } },
        subusers: { where: { userId }, select: { id: true } },
      },
    }),
    seesNodes
      ? db().node.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true, lastSeenAt: true, maintenance: true },
        })
      : Promise.resolve(null),
  ]);
  const now = requestTime();
  const nodeRows = (nodes ?? []).map((node) => ({ ...node, state: nodeState(node.lastSeenAt, now) }));
  const online = nodeRows.filter((node) => node.state === "online").length;
  const nodePreview = [...nodeRows]
    .sort((a, b) => NODE_ORDER[a.state] - NODE_ORDER[b.state] || a.name.localeCompare(b.name))
    .slice(0, NODE_PREVIEW);
  const items: DashboardServer[] = servers.map((server) => ({
    shortId: server.shortId,
    name: server.name,
    address: formatAddress(server.allocation.ipAlias ?? server.allocation.ip, server.allocation.port),
    egg: server.egg.name,
    node: server.node.name,
    shared: server.ownerId !== userId && server.subusers.length > 0,
    status: server.status,
  }));

  return (
    <>
      <PageHeader
        title={t("greeting", { name: current.user.displayName ?? current.user.username })}
        description={seesAll ? t("descriptionAdmin") : t("description")}
      />
      {current.user.rootAdmin && nodes?.length === 0 ? (
        <Notice tone="info" title={t("setupTitle")} className="mb-5">
          <p className="mb-2">{t("setupDescription")}</p>
          <Button asChild size="sm">
            <Link href="/setup/node">
              {t("setupAction")}
              <ArrowRightIcon aria-hidden />
            </Link>
          </Button>
        </Notice>
      ) : null}
      {items.length === 0 ? (
        <Card className="mb-6">
          <EmptyState icon={ServerIcon} title={t("empty")} description={t("emptyDescription")} />
        </Card>
      ) : (
        <ServerDashboard servers={items} />
      )}
      {nodeRows.length > 0 ? (
        <Card className="mt-6">
          <CardHeader className="flex items-center justify-between gap-3">
            <CardTitle>{t("nodes")}</CardTitle>
            <div className="flex items-center gap-3 text-sm">
              <span className="text-fg-faint">{t("nodesOnline", { online, total: nodeRows.length })}</span>
              <Link href="/admin/nodes" className="text-fg-muted hover:text-fg">
                {t("allNodes")}
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {nodePreview.map((node) => {
                const tone = node.maintenance
                  ? "warning"
                  : node.state === "online"
                    ? "positive"
                    : node.state === "offline"
                      ? "negative"
                      : "neutral";
                return (
                  <li key={node.id}>
                    <Link
                      href={`/admin/nodes/${node.id}`}
                      className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2 text-sm transition hover:border-line-strong hover:bg-surface-hover"
                    >
                      <StatusDot tone={tone} />
                      <span className="min-w-0 flex-1 truncate text-fg">{node.name}</span>
                      <span className="text-xs text-fg-faint">
                        {node.maintenance ? tn("maintenance") : tn(node.state)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
