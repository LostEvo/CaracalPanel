"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangleIcon, BoxesIcon, PlayIcon, SquareIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatTile } from "@/components/ui/stat-tile";
import { ServerStateBadge } from "@/components/servers/server-state-badge";
import type { DisplayState, PanelServerStatus, ServerStateResponse } from "@/lib/server-state";

export interface DashboardServer {
  shortId: string;
  name: string;
  address: string;
  egg: string;
  node: string;
  shared: boolean;
  status: PanelServerStatus | null;
}

/** Live-Zustände werden höchstens für so viele Server abgefragt (alle 15 s, nur bei sichtbarem Tab). */
const POLL_LIMIT = 60;
const POLL_INTERVAL_MS = 15_000;

const PROBLEM_STATES: readonly DisplayState[] = [
  "unreachable",
  "install_failed",
  "reinstall_failed",
  "suspended",
];

function useServerStates(servers: DashboardServer[]): Record<string, DisplayState> {
  const [states, setStates] = useState<Record<string, DisplayState>>({});
  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      for (const server of servers.slice(0, POLL_LIMIT)) {
        void fetch(`/api/servers/${server.shortId}/state`, { cache: "no-store", signal: controller.signal })
          .then(async (response) => {
            if (response.ok) {
              const body = (await response.json()) as ServerStateResponse;
              setStates((previous) =>
                previous[server.shortId] === body.state
                  ? previous
                  : { ...previous, [server.shortId]: body.state },
              );
            }
          })
          .catch(() => undefined);
      }
    };
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        load();
      }
    }, POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [servers]);
  return states;
}

/** Kennzahlen und Server-Kacheln der Startseite mit Live-Zuständen. */
export function ServerDashboard({ servers }: { servers: DashboardServer[] }) {
  const t = useTranslations("dashboard");
  const ts = useTranslations("servers");
  const live = useServerStates(servers);
  const stateOf = (server: DashboardServer): DisplayState | null => live[server.shortId] ?? server.status;
  const known = servers.filter((server) => stateOf(server) !== null).length;
  const count = (predicate: (state: DisplayState) => boolean) =>
    servers.filter((server) => {
      const state = stateOf(server);
      return state !== null && predicate(state);
    }).length;
  const pending = known < servers.length ? "…" : null;

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={t("stats.servers")} icon={BoxesIcon} value={servers.length} />
        <StatTile
          label={t("stats.running")}
          icon={PlayIcon}
          value={pending ?? count((state) => state === "running")}
        />
        <StatTile
          label={t("stats.stopped")}
          icon={SquareIcon}
          value={pending ?? count((state) => state === "offline")}
        />
        <StatTile
          label={t("stats.problems")}
          icon={AlertTriangleIcon}
          value={pending ?? count((state) => PROBLEM_STATES.includes(state))}
          sub={t("stats.problemsHint")}
        />
      </div>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {servers.map((server) => {
          const state = stateOf(server);
          return (
            <li key={server.shortId}>
              <Link
                href={`/servers/${server.shortId}`}
                className="group flex h-full flex-col gap-3 rounded-lg border border-line bg-surface p-4 transition hover:border-line-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block truncate font-medium text-fg group-hover:text-accent">
                      {server.name}
                    </span>
                    <span className="data block text-xs text-fg-faint">{server.shortId}</span>
                  </div>
                  {state ? <ServerStateBadge state={state} /> : <Badge aria-busy>{t("loading")}</Badge>}
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-fg-faint">{ts("address")}</dt>
                  <dd className="data truncate text-fg-muted">{server.address}</dd>
                  <dt className="text-fg-faint">{ts("egg")}</dt>
                  <dd className="truncate text-fg-muted">{server.egg}</dd>
                  <dt className="text-fg-faint">{ts("node")}</dt>
                  <dd className="truncate text-fg-muted">{server.node}</dd>
                </dl>
                {server.shared ? (
                  <Badge tone="info" className="self-start">
                    {ts("shared")}
                  </Badge>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
