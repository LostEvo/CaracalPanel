"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRightIcon, ShieldIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NAV_SECTIONS, isNavItemActive, type NavItem } from "./nav-config";

/**
 * Navigation der Seitenleiste in fester Reihenfolge: Dashboard, Server-Bereich (`serverNav`), Administration.
 * Die Administration lässt sich einklappen; der Zustand kommt vom Aufrufer, damit Desktop und Menü gleich sind.
 */
export function SidebarNav({
  collapsed,
  visibleItemIds,
  onNavigate,
  serverNav,
  adminOpen,
  onToggleAdmin,
}: {
  collapsed: boolean;
  visibleItemIds: readonly string[];
  onNavigate?: () => void;
  serverNav?: ReactNode;
  adminOpen: boolean;
  onToggleAdmin: () => void;
}) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const visible = new Set(visibleItemIds);

  const renderItem = (item: NavItem) => {
    const active = isNavItemActive(item, pathname);
    const label = t(`items.${item.labelKey}`);
    const link = (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition",
          active ? "bg-surface-hover text-fg" : "text-fg-muted hover:bg-surface hover:text-fg",
          collapsed && "justify-center px-0",
        )}
      >
        <item.icon
          className={cn(
            "size-4 shrink-0 transition",
            active ? "text-accent" : "text-fg-faint group-hover:text-fg-muted",
          )}
          aria-hidden
        />
        <span className={cn("truncate", collapsed && "sr-only")}>{label}</span>
      </Link>
    );
    return (
      <li key={item.id}>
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
  };

  return (
    <nav className="px-2.5 py-1.5" aria-label={t("label")}>
      {NAV_SECTIONS.map((section) => {
        const items = section.items.filter((item) => visible.has(item.id));
        const top = section.labelKey === undefined;
        if (items.length === 0) {
          return top ? <div key={section.id}>{serverNav}</div> : null;
        }
        if (top) {
          return (
            <div key={section.id}>
              <ul className="space-y-0.5 pt-1.5">{items.map(renderItem)}</ul>
              {serverNav}
            </div>
          );
        }
        const label = t(`sections.${section.labelKey ?? "admin"}`);
        const open = !section.collapsible || adminOpen;
        const listId = `nav-section-${section.id}`;
        const toggle = section.collapsible ? (
          collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleAdmin}
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-label={label}
                  className={cn(
                    "mx-auto mt-3 mb-1 flex size-9 items-center justify-center rounded-md transition hover:bg-surface",
                    open ? "text-fg-muted" : "text-fg-faint",
                  )}
                >
                  <ShieldIcon className="size-4" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">{label}</TooltipContent>
            </Tooltip>
          ) : (
            <button
              type="button"
              onClick={onToggleAdmin}
              aria-expanded={open}
              aria-controls={listId}
              className="flex w-full items-center gap-1.5 rounded-md px-2.5 pt-3.5 pb-1.5 text-2xs font-semibold tracking-[0.06em] text-fg-faint uppercase transition hover:text-fg-muted"
            >
              <span className="flex-1 text-left">{label}</span>
              <ChevronRightIcon
                className={cn("size-3.5 transition-transform", open && "rotate-90")}
                aria-hidden
              />
            </button>
          )
        ) : collapsed ? (
          <div className="mx-2.5 my-3 h-px bg-line" aria-hidden />
        ) : (
          <p className="px-2.5 pt-3.5 pb-1.5 text-2xs font-semibold tracking-[0.06em] text-fg-faint uppercase">
            {label}
          </p>
        );
        return (
          <div key={section.id} className="mb-2">
            {toggle}
            {open ? (
              <ul id={listId} className="space-y-0.5">
                {items.map(renderItem)}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
