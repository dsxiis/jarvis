"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { GlassCard } from "@/components/glass/glass-card";
import { relativeDate } from "@/lib/utils";
import { inferCategory } from "@/lib/categories";
import { AnimatedMoney, Money } from "@/components/animated-money";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { usePrivacy } from "@/lib/hooks/use-privacy";
import { brl } from "@/lib/utils";
import { CategoryDonut } from "./category-donut";
import { CashflowChart } from "./cashflow-chart";
import { CardsSection, type CardSummary } from "./cards-section";
import { AccountsSection, type CashAccount } from "./accounts-section";
import { QuickAddTransaction, type OptimisticTx } from "./quick-add-tx";
import { DashboardSkeleton } from "./skeleton";
import { HistorySection } from "./history-section";
import { InsightsSection } from "./insights-section";

interface DashboardData {
  monthIncome: number;
  monthExpense: number;
  monthBalance: number;
  byCategory: { category: string | null; total: number }[];
  cashflow: { day: string; kind: string; total: number }[];
  recentTransactions: {
    id: string; amount: number; kind: "income" | "expense";
    description: string; category: string | null; accountId: string | null; occurredAt: string;
  }[];
  openBills: { id: string; description: string; amount: number; dueDate: string; recurrence: string | null }[];
  activeSubs: { id: string; name: string; amount: number; chargeDay: number }[];
  subsMonthly: number;
  cards: CardSummary[];
  cashAccounts: CashAccount[];
  totalCashBalance: number;
  reservedBalance: number;
  defaultAccountId: string | null;
  allAccounts: { id: string; name: string; kind: string }[];
}

const POLL_MS = 30_000;

export function FinanceDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const { isPrivate } = usePrivacy();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/finance/dashboard", { cache: "no-store" });
      const json = (await res.json()) as DashboardData;
      setData(json);
    } catch (e) {
      console.error("dashboard load failed", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    let t: ReturnType<typeof setInterval> | null = null;
    function start() {
      if (t) return;
      t = setInterval(load, POLL_MS);
    }
    function stop() {
      if (t) { clearInterval(t); t = null; }
    }
    function onVisibility() {
      if (document.hidden) stop();
      else { load(); start(); }
    }
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  // Optimistic update: aplica uma transação localmente ANTES do refetch
  function applyOptimistic(tx: OptimisticTx) {
    setData((d) => {
      if (!d) return d;
      const signed = tx.kind === "income" ? tx.amount : -tx.amount;
      const updatedAccounts = d.cashAccounts.map((a) =>
        a.id === tx.accountId ? { ...a, balance: a.balance + signed } : a
      );
      return {
        ...d,
        totalCashBalance: d.totalCashBalance + signed,
        monthIncome: tx.kind === "income" ? d.monthIncome + tx.amount : d.monthIncome,
        monthExpense: tx.kind === "expense" ? d.monthExpense + tx.amount : d.monthExpense,
        monthBalance: d.monthBalance + signed,
        cashAccounts: updatedAccounts,
        recentTransactions: [
          {
            id: tx.tempId,
            amount: tx.amount,
            kind: tx.kind,
            description: tx.description,
            category: tx.category ?? null,
            accountId: tx.accountId,
            occurredAt: new Date().toISOString(),
          },
          ...d.recentTransactions.slice(0, 9),
        ],
      };
    });
  }

  if (loading && !data) return <DashboardSkeleton />;
  if (!data) {
    return (
      <div className="grid place-items-center py-24">
        <p className="text-sm text-muted-foreground">não consegui carregar.</p>
      </div>
    );
  }

  const monthName = new Date().toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="space-y-10">
      {/* ============ HERO ============ */}
      <section className="flex animate-fade-in flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Saldo</p>
            <PrivacyToggle />
          </div>
          <h1
            className={`mt-2 font-mono text-5xl font-semibold tracking-tight md:text-6xl ${
              data.totalCashBalance >= 0 ? "text-foreground" : "text-rose-500"
            }`}
          >
            <AnimatedMoney value={data.totalCashBalance} />
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-1.5 text-emerald-500">
              <ArrowUpRight className="size-4" />
              <AnimatedMoney value={data.monthIncome} className="font-mono" />
              <span className="text-muted-foreground">entrada</span>
            </div>
            <div className="flex items-center gap-1.5 text-rose-500">
              <ArrowDownRight className="size-4" />
              <AnimatedMoney value={data.monthExpense} className="font-mono" />
              <span className="text-muted-foreground">saída</span>
            </div>
            <span className="text-xs uppercase tracking-widest text-muted-foreground">em {monthName}</span>
          </div>
          {data.reservedBalance > 0 && (
            <div className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
              <span>🐷</span>
              <AnimatedMoney value={data.reservedBalance} className="font-mono" />
              <span>guardado em caixinhas</span>
            </div>
          )}
        </div>
        <QuickAddTransaction
          accounts={data.allAccounts}
          defaultAccountId={data.defaultAccountId}
          onOptimistic={applyOptimistic}
          onSaved={load}
        />
      </section>

      {/* ============ INSIGHTS ============ */}
      <InsightsSection />

      {/* ============ FLUXO ============ */}
      <section>
        <SectionHeader title="Fluxo de caixa" subtitle="últimos 30 dias" />
        <GlassCard padding="lg" className="mt-3">
          <div className="h-72">
            <CashflowChart data={data.cashflow} />
          </div>
        </GlassCard>
      </section>

      {/* ============ ONDE TÁ INDO + CONTAS A PAGAR + ASSINATURAS ============ */}
      <section className="grid gap-4 lg:grid-cols-3">
        <GlassCard padding="lg">
          <SectionHeader title="Por categoria" subtitle="este mês" tight />
          <CategoryDonut data={data.byCategory} centerValue={data.monthExpense} />
        </GlassCard>

        <GlassCard padding="lg">
          {(() => {
            const billsTotal = data.openBills.reduce((s, b) => s + b.amount, 0);
            const countLabel = `${data.openBills.length} pendente${data.openBills.length === 1 ? "" : "s"}`;
            const totalLabel = isPrivate ? "•••" : brl(billsTotal);
            return (
              <SectionHeader
                title="Contas a pagar"
                subtitle={data.openBills.length === 0 ? "tudo em dia" : `${countLabel} · ${totalLabel}`}
                tight
              />
            );
          })()}
          {data.openBills.length === 0 ? (
            <EmptyState text="nenhuma." />
          ) : (
            <ul className="mt-4 space-y-2">
              {data.openBills.map((b) => {
                const cat = inferCategory(b.description);
                return (
                  <li key={b.id} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="text-base">{cat.emoji}</span>
                      <div>
                        <p className="font-medium leading-tight">{b.description}</p>
                        <p className="text-[11px] text-muted-foreground">{relativeDate(b.dueDate)}</p>
                      </div>
                    </div>
                    <Money value={b.amount} className="font-mono" />
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>

        <GlassCard padding="lg">
          <SectionHeader
            title="Assinaturas"
            subtitle={data.activeSubs.length === 0 ? "—" : isPrivate ? "•••/mês" : `${brl(data.subsMonthly)}/mês`}
            tight
          />
          {data.activeSubs.length === 0 ? (
            <EmptyState text="nada recorrente." />
          ) : (
            <ul className="mt-4 space-y-2">
              {data.activeSubs.map((s) => {
                const cat = inferCategory(s.name);
                return (
                  <li key={s.id} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="text-base">{cat.emoji}</span>
                      <div>
                        <p className="font-medium leading-tight">{s.name}</p>
                        <p className="text-[11px] text-muted-foreground">dia {s.chargeDay}</p>
                      </div>
                    </div>
                    <Money value={s.amount} className="font-mono" />
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>
      </section>

      {/* ============ CARTÕES ============ */}
      <section>
        <CardsSection cards={data.cards} onRefresh={load} />
      </section>

      {/* ============ CONTAS ============ */}
      <section>
        <AccountsSection accounts={data.cashAccounts} onRefresh={load} />
      </section>

      {/* ============ HISTÓRICO ============ */}
      <HistorySection />

      {/* ============ ÚLTIMAS TRANSAÇÕES ============ */}
      <section>
        <SectionHeader title="Atividade recente" subtitle="últimas 10" />
        <GlassCard padding="lg" className="mt-3">
          {data.recentTransactions.length === 0 ? (
            <EmptyState text="ainda nada. clica em Registrar acima ou manda &ldquo;gastei 50 no mercado&rdquo; no Telegram." />
          ) : (
            <ul className="divide-y divide-border/40">
              {data.recentTransactions.map((tx) => {
                const cat = inferCategory(tx.category);
                return (
                  <li key={tx.id} className="flex items-center justify-between py-3 text-sm first:pt-1 last:pb-1">
                    <div className="flex items-center gap-3">
                      <div className="glass-subtle grid size-9 place-items-center rounded-xl text-lg">{cat.emoji}</div>
                      <div>
                        <p className="font-medium leading-tight">{tx.description}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {tx.category ?? "sem categoria"} · {relativeDate(new Date(tx.occurredAt))}
                        </p>
                      </div>
                    </div>
                    <Money
                      value={tx.amount}
                      prefix={tx.kind === "income" ? "+" : "-"}
                      className={tx.kind === "income" ? "font-mono text-sm text-emerald-500" : "font-mono text-sm text-rose-500"}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>
      </section>

      <footer className="pb-6 text-center text-[10px] uppercase tracking-[0.2em] text-muted-foreground/60">
        atualiza sozinho · {POLL_MS / 1000}s
      </footer>
    </div>
  );
}

function SectionHeader({ title, subtitle, tight }: { title: string; subtitle?: string; tight?: boolean }) {
  return (
    <div className={tight ? "flex items-center justify-between" : "flex items-end justify-between"}>
      <div>
        <h2 className={tight ? "text-[15px] font-semibold" : "text-base font-semibold tracking-tight"}>{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-[10.5px] uppercase tracking-[0.15em] text-muted-foreground/80">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p className="mt-4 text-sm text-muted-foreground">{text}</p>;
}
