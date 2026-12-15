import type { Terminal } from "@xterm/xterm";

/** Gesamte Ausgabe als Text; umbrochene Zeilen werden wieder zusammengesetzt, Leerzeilen am Ende entfernt. */
export function terminalText(terminal: Terminal): string {
  const buffer = terminal.buffer.active;
  const lines: string[] = [];
  for (let index = 0; index < buffer.length; index += 1) {
    const line = buffer.getLine(index);
    if (!line) {
      continue;
    }
    const text = line.translateToString(true);
    const last = lines.length - 1;
    if (line.isWrapped && last >= 0) {
      lines[last] = `${lines[last] ?? ""}${text}`;
    } else {
      lines.push(text);
    }
  }
  while (lines.length > 0 && (lines.at(-1) ?? "").trim() === "") {
    lines.pop();
  }
  return lines.join("\n");
}

/** Schreibt Text in die Zwischenablage; ohne Clipboard-API (kein HTTPS) über ein verstecktes Textfeld. */
export async function copyToClipboard(text: string): Promise<boolean> {
  // Ohne HTTPS fehlt navigator.clipboard, auch wenn die Typen es anders behaupten
  if (window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fällt auf den alten Weg zurück
    }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  try {
    // Einziger Weg ohne sicheren Kontext; die Clipboard-API wird oben bevorzugt
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}
