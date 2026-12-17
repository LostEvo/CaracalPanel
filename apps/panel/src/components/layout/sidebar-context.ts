"use client";

import { createContext, useContext } from "react";

/** Eingeklappter Zustand der Seitenleiste für Inhalte, die über einen Slot hineinkommen. */
export const SidebarCollapsedContext = createContext(false);

export function useSidebarCollapsed(): boolean {
  return useContext(SidebarCollapsedContext);
}
