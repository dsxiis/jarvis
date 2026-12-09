"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CheckSquare, NotebookText, Wallet, LayoutDashboard, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV = [
  { href: "/", label: "Hub", icon: LayoutDashboard },
  { href: "/financeiro", label: "Financeiro", icon: Wallet },
  { href: "/tarefas", label: "Tarefas", icon: CheckSquare },
  { href: "/calendario", label: "Calendário", icon: CalendarDays },
  { href: "/notas", label: "Notas", icon: NotebookText },
];

export function Nav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-4 z-40 mx-auto mt-4 max-w-6xl px-4">
      <nav className="glass-strong flex items-center justify-between rounded-2xl px-3 py-2">
        <Link href="/" className="flex items-center gap-2 px-2 py-1">
          <Sparkles className="size-5 text-primary" />
          <span className="font-semibold tracking-tight">Jarvis</span>
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-all",
                    active
                      ? "bg-foreground/10 text-foreground"
                      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                  )}
                >
                  <Icon className="size-4" />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <ThemeToggle />
      </nav>
    </header>
  );
}
