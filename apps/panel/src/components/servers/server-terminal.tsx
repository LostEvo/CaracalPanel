"use client";

import { useEffect, useRef } from "react";
import type { Terminal } from "@xterm/xterm";
import type { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import { copyToClipboard, terminalText } from "@/lib/terminal-copy";
import { formatTerminalLine, isSafeLink } from "@/lib/terminal-format";

export { copyToClipboard };

export const TERMINAL_SCROLLBACK = 5000;

/**
 * Verbindet Datenquelle und Terminal: Zeilen, die vor dem Laden von xterm ankommen, werden gepuffert und
 * beim Anhängen geschrieben.
 */
export class TerminalSink {
  private terminal: Terminal | null = null;
  private pending: string[] = [];

  attach(terminal: Terminal | null): void {
    this.terminal = terminal;
    if (terminal && this.pending.length > 0) {
      terminal.write(this.pending.join(""));
      this.pending = [];
    }
  }

  reset(): void {
    this.pending = [];
    this.terminal?.reset();
  }

  write(kind: "console" | "install", lines: readonly string[]): void {
    if (lines.length === 0) {
      return;
    }
    const text = lines.map((line) => formatTerminalLine(kind, line)).join("");
    if (this.terminal) {
      this.terminal.write(text);
    } else {
      this.pending.push(text);
      // Mehr als der Scrollback wird ohnehin nicht angezeigt
      if (this.pending.length > TERMINAL_SCROLLBACK) {
        this.pending.splice(0, this.pending.length - TERMINAL_SCROLLBACK);
      }
    }
  }
}

function cssVariable(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

function openLink(event: MouseEvent, uri: string) {
  event.preventDefault();
  if (isSafeLink(uri)) {
    window.open(uri, "_blank", "noopener,noreferrer");
  }
}

/** Zugriff auf das Terminal für Suche, Kopieren und Sprung ans Ende (Tastatur und Knöpfe). */
export interface TerminalSearch {
  find(term: string, direction: "next" | "previous"): boolean;
  clear(): void;
  scrollToBottom(): void;
  /** Markierter Text, sonst die gesamte Ausgabe im Scrollback. */
  copyText(): { text: string; scope: "selection" | "all" };
}

/**
 * Nur lesendes Terminal (Eingaben laufen über ein eigenes Feld). Lädt xterm erst im Browser, passt die
 * Größe an den Container an und übernimmt Farben und Schrift aus den Design-Tokens.
 */
export function ServerTerminal({
  sink,
  label,
  onSearchReady,
  onCopied,
}: {
  sink: TerminalSink;
  label: string;
  onSearchReady?: (search: TerminalSearch | null) => void;
  /** Rückmeldung nach Strg+C im Terminal (true = kopiert). */
  onCopied?: (ok: boolean) => void;
}) {
  const onCopiedRef = useRef(onCopied);
  useEffect(() => {
    onCopiedRef.current = onCopied;
  }, [onCopied]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    // Objekt statt let: die Zuweisung im Cleanup ist für die Typprüfung im async-Block sichtbar
    const state: { disposed: boolean; cleanup?: () => void } = { disposed: false };
    void (async () => {
      const [{ Terminal }, { FitAddon }, { SearchAddon }, { WebLinksAddon }] = await Promise.all([
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
        import("@xterm/addon-search"),
        import("@xterm/addon-web-links"),
      ]);
      if (state.disposed) {
        return;
      }
      const accent = cssVariable("--accent", "#f2a36b");
      const terminal = new Terminal({
        convertEol: false,
        disableStdin: true,
        cursorBlink: false,
        cursorStyle: "bar",
        cursorInactiveStyle: "none",
        scrollback: TERMINAL_SCROLLBACK,
        fontSize: 13,
        lineHeight: 1.35,
        fontFamily: cssVariable("--font-mono", "monospace"),
        screenReaderMode: false,
        allowProposedApi: false,
        linkHandler: { activate: openLink, allowNonHttpProtocols: false },
        theme: {
          background: cssVariable("--sunken", "#101216"),
          foreground: cssVariable("--fg", "#ececf0"),
          cursor: cssVariable("--sunken", "#101216"),
          selectionBackground: "rgba(232, 132, 63, 0.35)",
          selectionForeground: "#ffffff",
          brightMagenta: accent,
        },
      });
      const fit = new FitAddon();
      const search: SearchAddon = new SearchAddon();
      terminal.loadAddon(fit);
      terminal.loadAddon(search);
      terminal.loadAddon(new WebLinksAddon(openLink));
      terminal.open(container);
      // Strg/Cmd+C kopiert die Markierung, Strg/Cmd+A markiert alles (Eingaben laufen nicht über das Terminal)
      terminal.attachCustomKeyEventHandler((event) => {
        if (event.type !== "keydown" || !(event.ctrlKey || event.metaKey) || event.altKey) {
          return true;
        }
        const key = event.key.toLowerCase();
        if ((key === "c" || key === "insert") && terminal.hasSelection()) {
          event.preventDefault();
          void copyToClipboard(terminal.getSelection().trimEnd()).then((ok) => onCopiedRef.current?.(ok));
          return false;
        }
        if (key === "a") {
          event.preventDefault();
          terminal.selectAll();
          return false;
        }
        return true;
      });
      const textarea = container.querySelector("textarea");
      textarea?.setAttribute("aria-label", label);
      fit.fit();
      sink.attach(terminal);
      const observer = new ResizeObserver(() => {
        try {
          fit.fit();
        } catch {
          // Container gerade unsichtbar (z. B. beim Verlassen der Seite)
        }
      });
      observer.observe(container);
      onSearchReady?.({
        find: (term, direction) => {
          if (term === "") {
            search.clearDecorations();
            terminal.clearSelection();
            return false;
          }
          const options = { caseSensitive: false };
          return direction === "next" ? search.findNext(term, options) : search.findPrevious(term, options);
        },
        clear: () => {
          search.clearDecorations();
          terminal.clearSelection();
        },
        scrollToBottom: () => {
          terminal.scrollToBottom();
        },
        copyText: () =>
          terminal.hasSelection()
            ? { text: terminal.getSelection().trimEnd(), scope: "selection" }
            : { text: terminalText(terminal), scope: "all" },
      });
      state.cleanup = () => {
        observer.disconnect();
        sink.attach(null);
        onSearchReady?.(null);
        terminal.dispose();
      };
    })();
    return () => {
      state.disposed = true;
      state.cleanup?.();
    };
  }, [sink, label, onSearchReady]);

  return (
    <div
      ref={containerRef}
      className="h-[28rem] min-h-64 w-full overflow-hidden rounded-md border border-line bg-sunken px-2 py-1.5"
    />
  );
}
