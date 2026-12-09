"use client";

import { memo } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { inferCategory } from "@/lib/categories";
import { brl } from "@/lib/utils";
import { AnimatedMoney } from "@/components/animated-money";

interface Slice { category: string | null; total: number; }

export const CategoryDonut = memo(function CategoryDonut({ data, centerValue }: { data: Slice[]; centerValue: number }) {
  const enriched = data.map((d) => {
    const cat = inferCategory(d.category);
    return { ...d, name: cat.label, color: cat.color, emoji: cat.emoji };
  });

  if (enriched.length === 0) {
    return (
      <div className="mt-6 flex h-56 items-center justify-center text-sm text-muted-foreground">
        nenhum gasto esse mês.
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {/* Donut com texto centralizado — altura fixa */}
      <div className="relative h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={enriched}
              dataKey="total"
              nameKey="name"
              innerRadius="62%"
              outerRadius="90%"
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {enriched.map((s, i) => (
                <Cell key={i} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              cursor={false}
              contentStyle={{
                background: "rgba(20,20,24,0.85)",
                color: "white",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 12,
                backdropFilter: "blur(12px)",
                fontSize: 12,
              }}
              formatter={(value, _name, entry) => {
                const num = Number(value);
                const pct = centerValue > 0 ? ((num / centerValue) * 100).toFixed(1) : "0";
                const obj = entry?.payload as { emoji?: string; name?: string } | undefined;
                return [`${brl(num)} (${pct}%)`, `${obj?.emoji ?? ""} ${obj?.name ?? ""}`];
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Gasto no mês</p>
          <AnimatedMoney value={centerValue} className="mt-1 font-mono text-xl font-semibold text-foreground" />
        </div>
      </div>

      {/* Legenda compacta — fica abaixo, dentro do card */}
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5">
        {enriched.slice(0, 8).map((s, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground/5 px-2 py-0.5 text-[11px] text-muted-foreground"
          >
            <span className="size-1.5 rounded-full" style={{ background: s.color }} />
            <span className="text-foreground/80">{s.emoji}</span>
            <span>{s.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
});
