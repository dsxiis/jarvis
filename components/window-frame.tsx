"use client";

import { usePathname } from "next/navigation";
import { MacWindow } from "./mac-window";

const SECTION_TITLES: Record<string, string> = {
  "/": "Hub",
  "/financeiro": "Carteira",
  "/tarefas": "Tarefas",
  "/calendario": "Calendário",
  "/notas": "Notas",
};

export function WindowFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const title =
    SECTION_TITLES[pathname] ??
    Object.entries(SECTION_TITLES).find(([k]) => k !== "/" && pathname.startsWith(k))?.[1] ??
    "Jarvis";

  return (
    <MacWindow key={pathname} title={title} className="min-h-[calc(100vh-12rem)]">
      {children}
    </MacWindow>
  );
}
