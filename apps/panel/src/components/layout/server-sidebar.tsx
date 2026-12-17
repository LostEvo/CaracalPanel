"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { LucideIcon } from "lucide-react";
import {
  ArchiveIcon,
  BellIcon,
  CalendarClockIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  DatabaseIcon,
  FolderIcon,
  GitBranchIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  ScrollTextIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  WrenchIcon,
} from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusDot } from "@/components/ui/status-dot";
import { cn } from "@/lib/utils";
import { isTransitional, stateTone, type DisplayState, type ServerStateResponse } from "@/lib/server-state";
import { activeServerTab, serverTabHref, type ServerTabId } from "@/lib/server-tabs";
import type { SwitcherServer } from "@/server/services/server-switcher";
import { useSidebarCollapsed } from "./sidebar-context";
import { LAST_SERVER_COOKIE } from "./sidebar-state";

const TAB_ICONS: Record<ServerTabId, LucideIcon> = {
  overview: LayoutDashboardIcon,
  files: FolderIcon,
  logs: ScrollTextIcon,
  backups: ArchiveIcon,
  databases: DatabaseIcon,
  schedules: CalendarClockIcon,
  github: GitBranchIcon,
  notifications: BellIcon,
  startup: SlidersHorizontalIcon,
  users: UsersIcon,
  activity: HistoryIcon,
  manage: WrenchIcon,
};

/** Live-Zustände werden nur beim Öffnen des Umschalters und höchstens für so viele Server geladen. */
const STATE_LIMIT = 40;

/**
 * Server-Bereich der Seitenleiste: oben der Umschalter (Strg/Cmd+K), darunter die Bereiche des geöffneten oder
 * zuletzt geöffneten Servers. Beim Wechseln bleibt der Bereich erhalten, sofern der Nutzer ihn auf dem Ziel
 * sieht; außerhalb von Server-Seiten führt der Wechsel zur Übersicht des Servers.
 */
export function ServerSidebar({
  current,
  tabs,
  servers,
}: {
  current: { shortId: string; name: string };
  tabs: ServerTabId[];
  servers: SwitcherServer[];
}) {
  const t = useTranslations("servers");
  const collapsed = useSidebarCollapsed();
  const pathname = usePathname();
  const active = activeServerTab(pathname, current.shortId);
  const onServerPage = active !== null;

  // Merkt sich den geöffneten Server, damit andere Seiten dieselbe Seitenleiste zeigen
  useEffect(() => {
    if (onServerPage) {
      document.cookie = `${LAST_SERVER_COOKIE}=${current.shortId}; path=/; max-age=31536000; samesite=lax`;
    }
  }, [onServerPage, current.shortId]);

  return (
    <div className="mb-2">
      {collapsed ? (
        <div className="mx-2.5 my-3 h-px bg-line" aria-hidden />
      ) : (
        <p className="px-2.5 pt-3.5 pb-1.5 text-2xs font-semibold tracking-[0.06em] text-fg-faint uppercase">
          {t("switcher.section")}
        </p>
      )}
      <ServerSwitcher current={current} servers={servers} activeTab={active} collapsed={collapsed} />
      <nav aria-label={t("switcher.sectionLabel", { name: current.name })} className="mt-1.5">
        <ul className="space-y-0.5">
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab];
            const isActive = tab === active;
            const label = t(`tabs.${tab}`);
            const link = (
              <Link
                href={serverTabHref(current.shortId, tab)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition",
                  isActive ? "bg-surface-hover text-fg" : "text-fg-muted hover:bg-surface hover:text-fg",
                  collapsed && "justify-center px-0",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition",
                    isActive ? "text-accent" : "text-fg-faint group-hover:text-fg-muted",
                  )}
                  aria-hidden
                />
                <span className={cn("truncate", collapsed && "sr-only")}>{label}</span>
              </Link>
            );
            return (
              <li key={tab}>
                {collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>{link}</TooltipTrigger>
                    <TooltipContent side="right">{label}</TooltipContent>
                  </Tooltip>
                ) : (
                  link
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function ServerSwitcher({
  current,
  servers,
  activeTab,
  collapsed,
}: {
  current: { shortId: string; name: string };
  servers: SwitcherServer[];
  activeTab: ServerTabId | null;
  collapsed: boolean;
}) {
  const t = useTranslations("servers.switcher");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [states, setStates] = useState<Record<string, DisplayState>>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return servers;
    }
    return servers.filter(
      (server) => server.name.toLowerCase().includes(needle) || server.shortId.startsWith(needle),
    );
  }, [servers, query]);

  // Strg/Cmd+K öffnet den Umschalter, sofern diese Seitenleiste sichtbar ist (Desktop oder geöffnetes Menü)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k" &&
        triggerRef.current?.offsetParent
      ) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Zustände erst beim Öffnen laden, damit nicht jede Seite alle Server abfragt
  useEffect(() => {
    if (!open) {
      return;
    }
    const controller = new AbortController();
    for (const server of servers.slice(0, STATE_LIMIT)) {
      void fetch(`/api/servers/${server.shortId}/state`, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (response.ok) {
            const body = (await response.json()) as ServerStateResponse;
            setStates((previous) => ({ ...previous, [server.shortId]: body.state }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      controller.abort();
    };
  }, [open, servers]);

  const choose = (server: SwitcherServer) => {
    setOpen(false);
    setQuery("");
    setHighlight(0);
    if (server.shortId === current.shortId) {
      return;
    }
    const tab = activeTab && server.tabs.includes(activeTab) ? activeTab : "overview";
    router.push(serverTabHref(server.shortId, tab));
  };

  const move = (delta: number) => {
    if (filtered.length === 0) {
      return;
    }
    const next = (highlight + delta + filtered.length) % filtered.length;
    setHighlight(next);
    listRef.current?.querySelectorAll("[role=option]")[next]?.scrollIntoView({ block: "nearest" });
  };

  const trigger = (
    <PopoverPrimitive.Trigger asChild>
      <button
        ref={triggerRef}
        type="button"
        aria-label={collapsed ? t("label") : undefined}
        aria-haspopup="dialog"
        className={cn(
          "flex w-full items-center gap-2 rounded-md border border-line bg-surface text-left transition hover:border-line-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent",
          collapsed ? "h-9 justify-center" : "h-11 px-2.5",
        )}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded bg-accent/15 text-xs font-semibold text-accent uppercase">
          {current.name.slice(0, 1)}
        </span>
        {collapsed ? null : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-fg">{current.name}</span>
              <span className="data block text-2xs text-fg-faint">{current.shortId}</span>
            </span>
            <ChevronsUpDownIcon className="size-4 shrink-0 text-fg-faint" aria-hidden />
          </>
        )}
      </button>
    </PopoverPrimitive.Trigger>
  );

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          setQuery("");
          setHighlight(0);
        }
      }}
    >
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>{trigger}</TooltipTrigger>
          <TooltipContent side="right">{current.name}</TooltipContent>
        </Tooltip>
      ) : (
        trigger
      )}
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          side={collapsed ? "right" : "bottom"}
          sideOffset={6}
          aria-label={t("label")}
          className="z-50 w-72 overflow-hidden rounded-lg bg-overlay text-sm text-fg shadow-menu data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).querySelector("input")?.focus();
          }}
        >
          <div className="flex items-center gap-2 border-b border-line px-3">
            <SearchIcon className="size-4 shrink-0 text-fg-faint" aria-hidden />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlight(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  move(1);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  move(-1);
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  const target = filtered[highlight];
                  if (target) {
                    choose(target);
                  }
                }
              }}
              role="combobox"
              aria-expanded
              aria-controls="server-switcher-options"
              aria-activedescendant={
                filtered[highlight] ? `server-switcher-${filtered[highlight].shortId}` : undefined
              }
              placeholder={t("search")}
              aria-label={t("search")}
              autoComplete="off"
              spellCheck={false}
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-fg-faint"
            />
            <kbd className="data shrink-0 rounded border border-line px-1 text-2xs text-fg-faint">
              {t("shortcut")}
            </kbd>
          </div>
          <ul
            ref={listRef}
            id="server-switcher-options"
            role="listbox"
            aria-label={t("label")}
            className="max-h-80 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <li className="px-2 py-2 text-fg-faint">{t("noMatch")}</li>
            ) : (
              filtered.map((server, index) => {
                const state = states[server.shortId];
                const selected = server.shortId === current.shortId;
                return (
                  <li
                    key={server.shortId}
                    id={`server-switcher-${server.shortId}`}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => {
                      setHighlight(index);
                    }}
                    onClick={() => {
                      choose(server);
                    }}
                    className={cn(
                      "relative flex cursor-pointer items-center gap-2.5 rounded-md py-1.5 pr-8 pl-2 select-none",
                      index === highlight && "bg-surface-hover",
                    )}
                  >
                    <StatusDot
                      tone={state ? stateTone(state) : "neutral"}
                      pulse={state ? isTransitional(state) : false}
                      className={state ? undefined : "opacity-40"}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{server.name}</span>
                      <span className="data block text-2xs text-fg-faint">{server.shortId}</span>
                    </span>
                    {selected ? (
                      <CheckIcon
                        className="absolute top-1/2 right-2 size-4 -translate-y-1/2 text-accent"
                        aria-hidden
                      />
                    ) : null}
                  </li>
                );
              })
            )}
          </ul>
          <div className="border-t border-line p-1">
            <Link
              href="/"
              onClick={() => {
                setOpen(false);
              }}
              className="flex h-8 items-center rounded-md px-2 text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              {t("allServers")}
            </Link>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
