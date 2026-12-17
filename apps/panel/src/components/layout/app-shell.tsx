import type { ReactNode } from "react";
import { cookies } from "next/headers";
import type { CurrentSession } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { visibleNavItemIds } from "./nav-config";
import { ShellFrame } from "./shell-frame";
import { ADMIN_NAV_COOKIE, SIDEBAR_COOKIE, isAdminNavCollapsed, isSidebarCollapsed } from "./sidebar-state";

export async function AppShell({
  current,
  serverNav,
  children,
}: {
  current: CurrentSession;
  serverNav?: ReactNode;
  children: ReactNode;
}) {
  const [cookieStore, general] = await Promise.all([cookies(), getSettings("general")]);
  return (
    <ShellFrame
      branding={{ panelName: general.panelName, logoUrl: general.logoUrl }}
      user={{
        name: current.user.displayName ?? current.user.username,
        email: current.user.email,
        image: current.user.image,
      }}
      initialCollapsed={isSidebarCollapsed(cookieStore.get(SIDEBAR_COOKIE)?.value)}
      initialAdminOpen={!isAdminNavCollapsed(cookieStore.get(ADMIN_NAV_COOKIE)?.value)}
      visibleItemIds={visibleNavItemIds(current.adminPermissions)}
      version={process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0"}
      serverNav={serverNav}
    >
      {children}
    </ShellFrame>
  );
}
