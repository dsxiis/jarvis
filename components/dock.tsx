"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home, Wallet, CheckSquare, CalendarDays, NotebookText,
} from "lucide-react";

interface DockApp {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Cor do ícone — gradient from / to */
  from: string;
  to: string;
}

const APPS: DockApp[] = [
  { href: "/",            label: "Hub",       icon: Home,         from: "#64748b", to: "#475569" },
  { href: "/financeiro",  label: "Carteira",  icon: Wallet,       from: "#10b981", to: "#059669" },
  { href: "/tarefas",     label: "Tarefas",   icon: CheckSquare,  from: "#0ea5e9", to: "#0284c7" },
  { href: "/calendario",  label: "Calendário",icon: CalendarDays, from: "#f97316", to: "#ea580c" },
  { href: "/notas",       label: "Notas",     icon: NotebookText, from: "#a855f7", to: "#9333ea" },
];

export function Dock() {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <nav className="dock pointer-events-auto flex items-end gap-2 rounded-2xl px-2 py-2 backdrop-blur-2xl"
        style={{
          background: "rgba(20,22,28,0.45)",
          border: "1px solid rgba(255,255,255,0.08)",
          boxShadow: "0 1px 0 0 rgba(255,255,255,0.08) inset, 0 0 0 1px rgba(0,0,0,0.2), 0 20px 50px -15px rgba(0,0,0,0.5)",
        }}
      >
        {APPS.map((app) => {
          const active = isActive(app.href);
          const Icon = app.icon;
          return (
            <Link
              key={app.href}
              href={app.href}
              title={app.label}
              className="dock-item relative grid size-12 place-items-center rounded-xl"
              style={{
                background: `linear-gradient(135deg, ${app.from} 0%, ${app.to} 100%)`,
                boxShadow: "0 4px 8px -2px rgba(0,0,0,0.2), 0 2px 4px -1px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.2)",
              }}
            >
              <Icon className="size-5 text-white drop-shadow-sm" />
              {active && (
                <span className="absolute -bottom-3 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/70" />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
