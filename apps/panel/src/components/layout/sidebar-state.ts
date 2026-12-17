export const SIDEBAR_COOKIE = "gsp_sidebar";

export function isSidebarCollapsed(cookieValue: string | undefined): boolean {
  return cookieValue === "collapsed";
}

/** Administration in der Seitenleiste ein- oder ausgeklappt */
export const ADMIN_NAV_COOKIE = "gsp_admin_nav";

export function isAdminNavCollapsed(cookieValue: string | undefined): boolean {
  return cookieValue === "collapsed";
}

/** Zuletzt geöffneter Server: die Seitenleiste zeigt seine Bereiche auch auf anderen Seiten */
export const LAST_SERVER_COOKIE = "gsp_last_server";
