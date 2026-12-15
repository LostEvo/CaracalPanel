"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, ChevronDownIcon, SearchIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { fieldClass } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface OwnerOption {
  username: string;
  email: string;
  displayName: string | null;
}

/**
 * Auswahl des Besitzers mit Suche (Benutzername, Anzeigename, E-Mail). Übermittelt den Benutzernamen unter
 * `name`. Ein unsichtbares Pflichtfeld sorgt dafür, dass der Browser das Absenden ohne Auswahl verhindert und
 * das Feld rot markiert wird.
 */
export function OwnerSelect({
  name,
  options,
  defaultValue = "",
  invalid,
  describedBy,
}: {
  name: string;
  options: OwnerOption[];
  defaultValue?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const t = useTranslations("admin.servers.form");
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.username === value);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = needle
      ? options.filter((option) =>
          [option.username, option.email, option.displayName ?? ""].some((text) =>
            text.toLowerCase().includes(needle),
          ),
        )
      : options;
    return matches.slice(0, 100);
  }, [options, query]);

  const choose = (username: string) => {
    setValue(username);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <div className="relative" data-slot="owner-select">
        <PopoverPrimitive.Trigger asChild>
          <button
            ref={triggerRef}
            type="button"
            id={name}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={describedBy}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${name}-options`}
            aria-haspopup="listbox"
            data-slot="select-trigger"
            className={cn(
              fieldClass,
              "flex h-9 cursor-pointer items-center justify-between gap-2 text-left",
              !selected && "text-fg-faint",
            )}
          >
            <span className="truncate">
              {selected ? (
                <>
                  {selected.username}
                  <span className="text-fg-faint"> · {selected.email}</span>
                </>
              ) : value ? (
                value
              ) : (
                t("chooseOwner")
              )}
            </span>
            <ChevronDownIcon className="size-4 shrink-0 text-fg-faint" />
          </button>
        </PopoverPrimitive.Trigger>
        {/* Pflichtfeld für die Prüfung des Browsers; fokussiert öffnet es die Auswahl */}
        <input
          tabIndex={-1}
          aria-hidden
          name={name}
          value={value}
          required
          onChange={() => undefined}
          onFocus={() => {
            setOpen(true);
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      </div>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 w-(--radix-popover-trigger-width) min-w-64 overflow-hidden rounded-lg bg-overlay text-sm text-fg shadow-menu data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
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
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  const first = filtered[0];
                  if (first) {
                    choose(first.username);
                  }
                }
              }}
              placeholder={t("searchOwner")}
              aria-label={t("searchOwner")}
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-fg-faint"
            />
          </div>
          <ul
            id={`${name}-options`}
            role="listbox"
            aria-label={t("owner")}
            className="max-h-72 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <li className="px-2 py-2 text-fg-faint">{t("noOwnerMatch")}</li>
            ) : (
              filtered.map((option) => (
                <li key={option.username} role="option" aria-selected={option.username === value}>
                  <button
                    type="button"
                    onClick={() => {
                      choose(option.username);
                    }}
                    className="relative flex w-full cursor-default flex-col items-start rounded-md py-1.5 pr-8 pl-2 text-left outline-none select-none hover:bg-surface-hover focus-visible:bg-surface-hover"
                  >
                    <span className="truncate">
                      {option.username}
                      {option.displayName ? (
                        <span className="text-fg-muted"> · {option.displayName}</span>
                      ) : null}
                    </span>
                    <span className="truncate text-xs text-fg-faint">{option.email}</span>
                    {option.username === value ? (
                      <CheckIcon className="absolute top-1/2 right-2 size-4 -translate-y-1/2 text-accent" />
                    ) : null}
                  </button>
                </li>
              ))
            )}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
