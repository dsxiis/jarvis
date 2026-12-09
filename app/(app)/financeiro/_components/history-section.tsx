"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";
import { GlassCard } from "@/components/glass/glass-card";
import { Money } from "@/components/animated-money";
import { brl } from "@/lib/utils";
import { inferCategory } from "@/lib/categories";
import { usePrivacy } from "@/lib/hooks/use-privacy";

interface MonthEntry {
  month: string; // YYYY-MM
  income: number;
  expense: number;
  balance: number;
  topCategory: { category: string | null; total: number } | null;
}

interface HistoryData {
  months: MonthEntry[];
  delta: {
    incomePct: number | null;
    expensePct: number | null;
    expenseDiff: number;
    direction: "up" | "down" | "flat";
  } | null;
}

const MONTH_LABEL: Record<string, string> = {
  "01": "jan", "02": "fev", "03": "mar", "04": "abr",
  "05": "mai", "06": "jun", "07": "jul", "08": "ago",
  "09": "set", "10": "out", "11": "nov", "12": "dez",
};

function shortMonth(m: string) {
  const [y, mm] = m.split("-");
  return `${MONTH_LABEL[mm] ?? mm}/${y.slice(2)}`;
}

const POLL_MS = 60_000;

export function HistorySection() {
  const [data, setData] = useState<HistoryData | null>(null);
  const [months, setMonths] = useState(12);
  const { isPrivate } = usePrivacy();

  const load = useCallback(async (m: number) => {
    try {
      const res = await fetch(`/api/finance/history?months=${m}`, { cache: "no-store" });
      setData(await res.json());
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    load(months);
    const t = setInterval(() => load(months), POLL_MS);
    return () => clearInterval(t);
  }, [load, months]);

  if (!data) {
    return (
      <section className="space-y-3">
        <SectionHeader />
        <GlassCard padding="lg" className="h-72 animate-pulse" />
      </section>
    );
  }

  const chartData = data.months.map((m) => ({
    label: shortMonth(m.month),
    Entrada: m.income,
    Saída: m.expense,
  }));

  return (
    <section className="space-y-3">
      <SectionHeader months={months} setMonths={setMonths} />

      {/* Comparativo do mês atual vs anterior */}
      {data.delta && <DeltaCards data={data} isPrivate={isPrivate} />}

      {/* Gráfico de barras */}
      <GlassCard padding="lg">
        <div className="h-72">
          <MonthlyBars data={chartData} />
        </div>
      </GlassCard>

      {/* Tabela / cards de cada mês */}
      <GlassCard padding="lg">
        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {[...data.months].reverse().slice(0, 8).map((m) => (
            <MonthCard key={m.month} entry={m} />
          ))}
        </div>
      </GlassCard>
    </section>
  );
}

function SectionHeader({ months, setMonths }: { months?: number; setMonths?: (n: number) => void }) {
  return (
    <div className="flex items-end justify-between">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Histórico</h2>
        <p className="mt-0.5 text-[11px] uppercase tracking-widest text-muted-foreground">
          comparativo mês a mês
        </p>
      </div>
      {setMonths && (
        <div className="glass-subtle flex items-center rounded-lg p-0.5 text-xs">
          {[6, 12, 24].map((n) => (
            <button
              key={n}
              onClick={() => setMonths(n)}
              className={`rounded px-2.5 py-1 transition-colors ${months === n ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {n}m
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DeltaCards({ data, isPrivate }: { data: HistoryData; isPrivate: boolean }) {
  const last = data.months[data.months.length - 1];
  const prev = data.months[data.months.length - 2];
  if (!last || !prev || !data.delta) return null;

  const direction = data.delta.direction;
  const dirIcon = direction === "up" ? <TrendingUp className="size-3.5" /> : direction === "down" ? <TrendingDown className="size-3.5" /> : <Minus className="size-3.5" />;
  const dirColor = direction === "down" ? "text-emerald-400" : direction === "up" ? "text-rose-400" : "text-muted-foreground";

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <GlassCard padding="md">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{shortMonth(last.month)} (atual)</p>
        <p className="mt-1 font-mono text-xl font-semibold text-rose-400">
          {isPrivate ? "R$ •••" : brl(last.expense)}
        </p>
        <p className="text-[11px] text-muted-foreground">gastos no mês</p>
      </GlassCard>
      <GlassCard padding="md">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{shortMonth(prev.month)} (anterior)</p>
        <p className="mt-1 font-mono text-xl font-semibold text-muted-foreground">
          {isPrivate ? "R$ •••" : brl(prev.expense)}
        </p>
        <p className="text-[11px] text-muted-foreground">gastos no mês</p>
      </GlassCard>
      <GlassCard padding="md">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">variação</p>
        <p className={`mt-1 flex items-center gap-1.5 font-mono text-xl font-semibold ${dirColor}`}>
          {dirIcon}
          {data.delta.expensePct == null
            ? "—"
            : `${data.delta.expensePct > 0 ? "+" : ""}${data.delta.expensePct.toFixed(0)}%`}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {direction === "down"
            ? `economizou ${isPrivate ? "•••" : brl(Math.abs(data.delta.expenseDiff))} 🎉`
            : direction === "up"
              ? `gastou ${isPrivate ? "•••" : brl(data.delta.expenseDiff)} a mais`
              : "estável"}
        </p>
      </GlassCard>
    </div>
  );
}

const MonthlyBars = memo(function MonthlyBars({
  data,
}: {
  data: { label: string; Entrada: number; Saída: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
        <defs>
          <linearGradient id="histInc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(142 71% 50%)" stopOpacity={1} />
            <stop offset="100%" stopColor="hsl(142 71% 50%)" stopOpacity={0.4} />
          </linearGradient>
          <linearGradient id="histExp" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(0 84% 60%)" stopOpacity={1} />
            <stop offset="100%" stopColor="hsl(0 84% 60%)" stopOpacity={0.4} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.15} vertical={false} />
        <XAxis
          dataKey="label"
          stroke="hsl(var(--muted-foreground))"
          fontSize={10}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          stroke="hsl(var(--muted-foreground))"
          fontSize={10}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
          width={42}
        />
        <Tooltip
          cursor={{ fill: "rgba(255,255,255,0.04)" }}
          contentStyle={{
            background: "rgba(20,20,24,0.9)",
            color: "white",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 12,
            backdropFilter: "blur(12px)",
            fontSize: 12,
          }}
          formatter={(value) => brl(Number(value))}
        />
        <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="circle" />
        <Bar dataKey="Entrada" fill="url(#histInc)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="Saída" fill="url(#histExp)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
});

function MonthCard({ entry }: { entry: MonthEntry }) {
  const cat = entry.topCategory ? inferCategory(entry.topCategory.category) : null;
  const positive = entry.balance >= 0;
  return (
    <div className="glass-subtle rounded-xl p-3">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{shortMonth(entry.month)}</p>
      <div className="mt-2 space-y-0.5 text-xs">
        <div className="flex justify-between">
          <span className="text-emerald-400">entrada</span>
          <Money value={entry.income} className="font-mono text-emerald-400" />
        </div>
        <div className="flex justify-between">
          <span className="text-rose-400">saída</span>
          <Money value={entry.expense} className="font-mono text-rose-400" />
        </div>
        <div className="flex justify-between border-t border-border/40 pt-1.5">
          <span className="text-muted-foreground">saldo</span>
          <Money
            value={entry.balance}
            className={`font-mono font-semibold ${positive ? "text-emerald-400" : "text-rose-400"}`}
          />
        </div>
        {cat && entry.topCategory && (
          <div className="flex items-center gap-1.5 pt-1.5 text-[10px] text-muted-foreground">
            <span className="text-sm">{cat.emoji}</span>
            <span>top: {entry.topCategory.category ?? "—"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
