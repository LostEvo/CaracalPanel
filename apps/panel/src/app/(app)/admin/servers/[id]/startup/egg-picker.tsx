"use client";

import { useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import { ArrowRightLeftIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Aktuelles Egg und Auswahl eines anderen; der Wechsel selbst folgt auf der Vorschau (?egg=…). */
export function EggPicker({
  serverId,
  currentEggId,
  eggs,
}: {
  serverId: string;
  currentEggId: string;
  eggs: { id: string; name: string; nest: string }[];
}) {
  const t = useTranslations("admin.servers.egg");
  const others = eggs.filter((egg) => egg.id !== currentEggId);
  const [choice, setChoice] = useState("");
  if (others.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={choice} onValueChange={setChoice}>
        <SelectTrigger className="w-72" aria-label={t("choose")}>
          <SelectValue placeholder={t("choose")} />
        </SelectTrigger>
        <SelectContent>
          {others.map((egg) => (
            <SelectItem key={egg.id} value={egg.id}>
              {egg.nest} / {egg.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {choice ? (
        <Link
          href={`/admin/servers/${serverId}/startup?egg=${encodeURIComponent(choice)}` as Route}
          className={buttonVariants({ variant: "secondary" })}
        >
          <ArrowRightLeftIcon />
          {t("change")}
        </Link>
      ) : (
        <span
          className={buttonVariants({ variant: "secondary", className: "pointer-events-none opacity-50" })}
          aria-disabled
        >
          <ArrowRightLeftIcon />
          {t("change")}
        </span>
      )}
    </div>
  );
}
