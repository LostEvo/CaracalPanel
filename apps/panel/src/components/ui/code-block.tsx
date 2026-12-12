"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/**
 * Mehrzeiliger Code (z. B. Konfigurationsdateien) mit Kopierknopf. Lange Zeilen scrollen im Block;
 * mit `wrap` brechen sie um (z. B. Startbefehle, die nur aus einer langen Zeile bestehen).
 */
export function CodeBlock({
  code,
  label,
  className,
  wrap = false,
}: {
  code: string;
  label: string;
  className?: string;
  wrap?: boolean;
}) {
  const t = useTranslations("common");
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("relative min-w-0 rounded-md border border-line bg-sunken", className)}>
      <Button
        variant="secondary"
        size="sm"
        className="absolute top-2 right-2"
        onClick={() => {
          void navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => {
              setCopied(false);
            }, 2000);
          });
        }}
      >
        {copied ? <CheckIcon className="text-positive" /> : <CopyIcon />}
        {copied ? t("copied") : t("copy")}
      </Button>
      <pre
        aria-label={label}
        tabIndex={0}
        className={cn(
          "data overflow-x-auto p-4 pr-28 text-xs leading-relaxed text-fg",
          wrap && "break-all whitespace-pre-wrap",
        )}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
