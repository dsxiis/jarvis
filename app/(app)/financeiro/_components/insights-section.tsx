"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/glass/glass-card";
import { Money } from "@/components/animated-money";

interface Insight {
  id: string;
  emoji: string;
  title: string;
  detail: string;
  tone: "good" | "warn" | "neutral";
}

interface InsightsData {
  insights: Insight[];
  todayExpense: number;
  dailyLimit: number | null;
  dailyPct: number | null;
}

const POLL_MS = 60_000;

export function InsightsSection() {
  const [data, setData] = useState<InsightsData | null>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let canceled = false;
    async function load() {
      try {
        const [prefRes, insRes] = await Promise.all([
          fetch("/api/preferences", { cache: "no-store" }),
          fetch("/api/finance/insights", { cache: "no-store" }),
        ]);
        const prefs = await prefRes.json();
        if (canceled) return;
        setVisible(prefs.showInsights !== false);
        const json = await insRes.json();
        if (canceled) return;
        setData(json);
      } catch {}
    }
    load();
    const t = setInterval(load, POLL_MS);
    return () => { canceled = true; clearInterval(t); };
  }, []);

  if (!visible) return null;
  if (!data || (data.insights.length === 0 && !data.dailyLimit)) return null;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Insights</h2>
        <p className="mt-0.5 text-[11px] uppercase tracking-widest text-muted-foreground">
          padrões e análises
        </p>
      </div>

      {/* Barra de progresso do limite diário */}
      {data.dailyLimit !== null && data.dailyPct !== null && (
        <GlassCard padding="md">
          <DailyLimitBar
            today={data.todayExpense}
            limit={data.dailyLimit}
            pct={data.dailyPct}
          />
        </GlassCard>
      )}

      {/* Cards de insights */}
      {data.insights.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.insights.map((ins) => (
            <InsightCard key={ins.id} insight={ins} />
          ))}
        </div>
      )}
    </section>
  );
}

function InsightCard({ insight }: { insight: Insight }) {
  const toneColor =
    insight.tone === "good" ? "border-emerald-500/30 bg-emerald-500/5"
    : insight.tone === "warn" ? "border-amber-500/30 bg-amber-500/5"
    : "";
  return (
    <GlassCard padding="md" className={toneColor}>
      <div className="flex items-start gap-3">
        <div className="text-2xl">{insight.emoji}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{insight.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{insight.detail}</p>
        </div>
      </div>
    </GlassCard>
  );
}

function DailyLimitBar({ today, limit, pct }: { today: number; limit: number; pct: number }) {
  const clamped = Math.min(100, pct);
  const barColor = pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
          Hoje
        </p>
        <div className="text-right">
          <Money value={today} className="font-mono text-sm font-semibold" />
          <span className="ml-1 text-xs text-muted-foreground">
            / <Money value={limit} className="font-mono" />
          </span>
        </div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10">
        <div
          className={`h-full transition-all duration-500 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <p className="mt-1.5 text-[10px] text-muted-foreground">
        {pct >= 100
          ? "🚨 passou do limite diário"
          : pct >= 80
            ? `⚠️ ${pct.toFixed(0)}% do limite diário`
            : `${pct.toFixed(0)}% do limite diário`}
      </p>
    </div>
  );
}
