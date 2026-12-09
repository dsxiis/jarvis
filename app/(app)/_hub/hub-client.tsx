"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Wallet, CheckSquare, ArrowUpRight, ArrowDownRight, ArrowRight, Receipt } from "lucide-react";
import { GlassCard } from "@/components/glass/glass-card";
import { AnimatedMoney, Money } from "@/components/animated-money";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { relativeDate } from "@/lib/utils";
import { inferCategory } from "@/lib/categories";
import { MonthCalendar } from "./month-calendar";

interface HubData {
  monthIncome: number;
  monthExpense: number;
  totalCashBalance: number;
  recentTransactions: { id: string; amount: number; kind: "income" | "expense"; description: string; category: string | null; occurredAt: string }[];
  todaysTasks: { id: string; title: string; dueDate: string | null }[];
  todaysEvents: { id: string; title: string; startAt: string; location: string | null }[];
  weekEvents: { id: string; title: string; startAt: string }[];
  openBills: { id: string; description: string; amount: number; dueDate: string }[];
  monthEvents: { id: string; title: string; startAt: string; endAt: string; location: string | null }[];
}

const POLL_MS = 30_000;

export function HubClient() {
  const [data, setData] = useState<HubData | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/hub", { cache: "no-store" });
      setData(await res.json());
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setInterval> | null = setInterval(load, POLL_MS);
    function onVis() {
      if (document.hidden) { if (t) { clearInterval(t); t = null; } }
      else if (!t) { load(); t = setInterval(load, POLL_MS); }
    }
    document.addEventListener("visibilitychange", onVis);
    return () => { if (t) clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  return (
    <div className="space-y-6">
      <Greeting />

      {/* Linha 1: Carteira + Tarefas + Contas a pagar */}
      <div className="grid gap-4 md:grid-cols-3">
        <WalletWidget data={data} />
        <TasksWidget data={data} />
        <BillsWidget data={data} />
      </div>

      {/* Linha 2: Calendário do mês + Atividade recente */}
      <div className="grid gap-4 md:grid-cols-5">
        <div className="md:col-span-2">
          <MonthCalendar events={data?.monthEvents ?? null} />
        </div>
        <ActivityWidget data={data} className="md:col-span-3" />
      </div>
    </div>
  );
}

function Greeting() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const h = now.getHours();
  const greeting = h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const dateLabel = now.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  return (
    <header className="space-y-1">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{greeting}{process.env.NEXT_PUBLIC_OWNER_NAME ? `, ${process.env.NEXT_PUBLIC_OWNER_NAME}` : ""}.</h1>
      <p className="text-sm capitalize text-muted-foreground">{dateLabel}</p>
    </header>
  );
}

// ============ Widgets ============

function WidgetHeader({ icon: Icon, title, href, color }: { icon: React.ComponentType<{ className?: string }>; title: string; href: string; color: string }) {
  return (
    <Link href={href} className="group flex items-center justify-between">
      <div className="flex items-center gap-2">
        <div className="grid size-7 place-items-center rounded-lg" style={{ background: color }}>
          <Icon className="size-3.5 text-white" />
        </div>
        <span className="text-sm font-semibold">{title}</span>
      </div>
      <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
    </Link>
  );
}

function WalletWidget({ data }: { data: HubData | null }) {
  return (
    <GlassCard padding="md" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Link href="/financeiro" className="group flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-lg" style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}>
            <Wallet className="size-3.5 text-white" />
          </div>
          <span className="text-sm font-semibold">Carteira</span>
          <ArrowRight className="size-3 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
        </Link>
        <PrivacyToggle />
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Saldo</p>
        {data ? (
          <AnimatedMoney value={data.totalCashBalance} className="mt-1 block font-mono text-3xl font-semibold" />
        ) : (
          <div className="mt-1 h-8 w-32 animate-pulse rounded-lg bg-foreground/10" />
        )}
      </div>
      <div className="flex items-center gap-4 text-xs">
        <div className="flex items-center gap-1 text-emerald-400">
          <ArrowUpRight className="size-3.5" />
          {data ? <Money value={data.monthIncome} className="font-mono" /> : <span className="font-mono">—</span>}
        </div>
        <div className="flex items-center gap-1 text-rose-400">
          <ArrowDownRight className="size-3.5" />
          {data ? <Money value={data.monthExpense} className="font-mono" /> : <span className="font-mono">—</span>}
        </div>
      </div>
    </GlassCard>
  );
}

function TasksWidget({ data }: { data: HubData | null }) {
  return (
    <GlassCard padding="md" className="flex flex-col gap-4">
      <WidgetHeader icon={CheckSquare} title="Tarefas" href="/tarefas" color="linear-gradient(135deg,#0ea5e9,#0284c7)" />
      {!data ? (
        <div className="space-y-2">
          {[0,1,2].map((i) => <div key={i} className="h-3 w-full animate-pulse rounded-full bg-foreground/10" />)}
        </div>
      ) : data.todaysTasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">livre, sem tarefas hoje 🎉</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {data.todaysTasks.slice(0, 4).map((t) => (
            <li key={t.id} className="flex items-start gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-sky-400/60" />
              <span className="leading-snug">{t.title}</span>
            </li>
          ))}
          {data.todaysTasks.length > 4 && (
            <li className="text-[11px] text-muted-foreground">+ {data.todaysTasks.length - 4} pra hoje</li>
          )}
        </ul>
      )}
    </GlassCard>
  );
}

function ActivityWidget({ data, className }: { data: HubData | null; className?: string }) {
  return (
    <GlassCard padding="md" className={`flex flex-col gap-4 ${className ?? ""}`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">Atividade recente</span>
        <Link href="/financeiro" className="text-[11px] text-muted-foreground transition-colors hover:text-foreground">ver todas</Link>
      </div>
      {!data ? (
        <div className="space-y-2">
          {[0,1,2].map((i) => <div key={i} className="h-9 w-full animate-pulse rounded-lg bg-foreground/10" />)}
        </div>
      ) : data.recentTransactions.length === 0 ? (
        <p className="text-sm text-muted-foreground">manda &ldquo;gastei X em Y&rdquo; no Telegram pra começar.</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {data.recentTransactions.map((tx) => {
            const cat = inferCategory(tx.category);
            return (
              <li key={tx.id} className="flex items-center justify-between py-2 text-sm first:pt-0 last:pb-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-base">{cat.emoji}</span>
                  <div>
                    <p className="leading-tight">{tx.description}</p>
                    <p className="text-[10px] text-muted-foreground">{relativeDate(new Date(tx.occurredAt))}</p>
                  </div>
                </div>
                <Money
                  value={tx.amount}
                  prefix={tx.kind === "income" ? "+" : "-"}
                  className={tx.kind === "income" ? "font-mono text-xs text-emerald-400" : "font-mono text-xs text-rose-400"}
                />
              </li>
            );
          })}
        </ul>
      )}
    </GlassCard>
  );
}

function BillsWidget({ data }: { data: HubData | null }) {
  const total = data ? data.openBills.reduce((s, b) => s + b.amount, 0) : 0;
  return (
    <GlassCard padding="md" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="size-3.5 text-muted-foreground" />
          <span className="text-sm font-semibold">A pagar</span>
        </div>
        {data && data.openBills.length > 0 && (
          <Money value={total} className="font-mono text-xs text-muted-foreground" />
        )}
      </div>
      {!data ? (
        <div className="space-y-2">
          {[0,1].map((i) => <div key={i} className="h-3 w-full animate-pulse rounded-full bg-foreground/10" />)}
        </div>
      ) : data.openBills.length === 0 ? (
        <p className="text-sm text-muted-foreground">nada vencendo. respira 😌</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {data.openBills.map((b) => (
            <li key={b.id} className="flex items-center justify-between">
              <div>
                <p className="leading-tight">{b.description}</p>
                <p className="text-[10px] text-muted-foreground">vence {relativeDate(b.dueDate)}</p>
              </div>
              <Money value={b.amount} className="font-mono text-xs" />
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
