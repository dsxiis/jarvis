"use client";

import { memo } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { brl } from "@/lib/utils";

interface DayRow { day: string; kind: string; total: number; }

export const CashflowChart = memo(function CashflowChart({ data }: { data: DayRow[] }) {
  const map = new Map<string, { day: string; income: number; expense: number }>();
  const now = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    map.set(key, { day: key, income: 0, expense: 0 });
  }
  for (const r of data) {
    const entry = map.get(r.day) ?? { day: r.day, income: 0, expense: 0 };
    if (r.kind === "income") entry.income = r.total;
    else if (r.kind === "expense") entry.expense = r.total;
    map.set(r.day, entry);
  }
  const rows = Array.from(map.values()).map((r) => ({
    day: r.day,
    label: r.day.slice(5), // MM-DD
    Entrada: r.income,
    Saída: r.expense,
  }));

  if (rows.every((r) => r.Entrada === 0 && r.Saída === 0)) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        nenhuma movimentação nos últimos 30 dias.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
        <defs>
          <linearGradient id="incBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(142 71% 50%)" stopOpacity={1} />
            <stop offset="100%" stopColor="hsl(142 71% 50%)" stopOpacity={0.4} />
          </linearGradient>
          <linearGradient id="expBar" x1="0" y1="0" x2="0" y2="1">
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
          tick={{ fontSize: 10 }}
          interval="preserveStartEnd"
          minTickGap={32}
        />
        <YAxis
          stroke="hsl(var(--muted-foreground))"
          fontSize={10}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
          width={48}
        />
        <Tooltip
          cursor={{ fill: "rgba(255,255,255,0.04)" }}
          contentStyle={{
            background: "rgba(20,20,24,0.85)",
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: 12,
            backdropFilter: "blur(12px)",
            fontSize: 12,
          }}
          formatter={(value) => brl(Number(value))}
        />
        <Bar dataKey="Entrada" fill="url(#incBar)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="Saída" fill="url(#expBar)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
});
