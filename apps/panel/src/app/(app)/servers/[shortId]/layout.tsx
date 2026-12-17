import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRightIcon } from "lucide-react";
import { TabNav } from "@/components/ui/tab-nav";
import { PageHeader } from "@/components/ui/page-header";
import { requireServerAccess } from "@/server/auth/server-access";
import { SERVER_TABS, serverTabHref, visibleServerTabs } from "@/lib/server-tabs";

export default async function ServerLayout({
  params,
  children,
}: {
  params: Promise<{ shortId: string }>;
  children: ReactNode;
}) {
  const { shortId } = await params;
  const access = await requireServerAccess(shortId);
  const [t, tDashboard] = await Promise.all([getTranslations("servers"), getTranslations("dashboard")]);
  return (
    <>
      <PageHeader
        title={access.server.name}
        description={<span className="data text-fg-muted">{access.server.shortId}</span>}
        breadcrumbs={
          <>
            <Link href="/" className="hover:text-fg">
              {tDashboard("title")}
            </Link>
            <ChevronRightIcon className="size-3.5" aria-hidden />
            <span className="text-fg-muted">{access.server.name}</span>
          </>
        }
      />
      {/* Ab lg stehen die Bereiche in der Seitenleiste (Slot @sidebar) */}
      <TabNav
        className="lg:hidden"
        items={visibleServerTabs(access).map((tab) => ({
          href: serverTabHref(access.server.shortId, tab),
          label: t(`tabs.${tab}`),
          prefix: SERVER_TABS.find((entry) => entry.id === tab)?.prefix ?? false,
        }))}
      />
      {children}
    </>
  );
}
