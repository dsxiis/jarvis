import { NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { getCachedPreferences } from "@/lib/preferences";
import { and, eq, gte, sql, desc, lte } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface Insight {
  id: string;
  emoji: string;
  title: string;
  detail: string;
  tone: "good" | "warn" | "neutral";
}

export async function GET() {
  const userId = await getOwnerId();
  const db = requireDb();
  const prefs = await getCachedPreferences(userId);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // ============ MÊS ATUAL ============
  const monthRows = await db
    .select({
      kind: transactions.kind,
      category: transactions.category,
      total: sql<string>`sum(${transactions.amount})::text`,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, monthStart)))
    .groupBy(transactions.kind, transactions.category);

  const monthExpenseTotal = monthRows
    .filter((r) => r.kind === "expense")
    .reduce((s, r) => s + Number(r.total ?? 0), 0);
  const monthCategories = monthRows
    .filter((r) => r.kind === "expense" && r.category)
    .map((r) => ({ category: r.category as string, total: Number(r.total ?? 0) }))
    .sort((a, b) => b.total - a.total);

  // ============ MÊS PASSADO ============
  const lastMonthRow = await db
    .select({ total: sql<string>`sum(${transactions.amount})::text` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, lastMonthStart),
        lte(transactions.occurredAt, lastMonthEnd)
      )
    );
  const lastMonthExpense = Number(lastMonthRow[0]?.total ?? 0);

  // ============ WEEKEND VS WEEKDAY (últimos 30d) ============
  const last30Days = new Date(now.getTime() - 30 * 86400_000);
  const wkndRows = await db
    .select({
      dow: sql<string>`extract(dow from ${transactions.occurredAt} at time zone 'America/Sao_Paulo')::int::text`,
      total: sql<string>`sum(${transactions.amount})::text`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, last30Days)
      )
    )
    .groupBy(sql`1`);
  let weekendTotal = 0;
  let weekdayTotal = 0;
  let weekendDays = 0;
  let weekdayDays = 0;
  // Conta dias da semana nos últimos 30d
  for (let i = 0; i < 30; i++) {
    const d = new Date(now.getTime() - i * 86400_000);
    const dow = d.getDay();
    if (dow === 0 || dow === 6) weekendDays++;
    else weekdayDays++;
  }
  for (const r of wkndRows) {
    const dow = Number(r.dow);
    if (dow === 0 || dow === 6) weekendTotal += Number(r.total ?? 0);
    else weekdayTotal += Number(r.total ?? 0);
  }
  const weekendAvg = weekendDays > 0 ? weekendTotal / weekendDays : 0;
  const weekdayAvg = weekdayDays > 0 ? weekdayTotal / weekdayDays : 0;

  // ============ MAIOR GASTO ÚNICO (mês atual) ============
  const [biggest] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, monthStart)
      )
    )
    .orderBy(desc(transactions.amount))
    .limit(1);

  // ============ GASTO HOJE (pra limite diário) ============
  const [today] = await db
    .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, todayStart)
      )
    );
  const todayExpense = Number(today?.total ?? 0);

  // ============ MONTA OS INSIGHTS ============
  const insights: Insight[] = [];

  // 1) Variação mês a mês
  if (lastMonthExpense > 0 && monthExpenseTotal > 0) {
    const pct = ((monthExpenseTotal - lastMonthExpense) / lastMonthExpense) * 100;
    if (Math.abs(pct) > 5) {
      const diff = Math.abs(monthExpenseTotal - lastMonthExpense);
      if (pct < 0) {
        insights.push({
          id: "vs-last-month",
          emoji: "🎉",
          title: `Economizou ${Math.abs(pct).toFixed(0)}% vs mês passado`,
          detail: `R$ ${diff.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} a menos. continua assim.`,
          tone: "good",
        });
      } else {
        insights.push({
          id: "vs-last-month",
          emoji: "⚠️",
          title: `Gastando ${pct.toFixed(0)}% a mais que mês passado`,
          detail: `R$ ${diff.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} acima — vale dar uma olhada.`,
          tone: "warn",
        });
      }
    }
  }

  // 2) Categoria dominante
  if (monthCategories.length > 0 && monthExpenseTotal > 0) {
    const top = monthCategories[0];
    const pct = (top.total / monthExpenseTotal) * 100;
    if (pct >= 30) {
      insights.push({
        id: "top-category",
        emoji: "📊",
        title: `${pct.toFixed(0)}% dos gastos em "${top.category}"`,
        detail: `R$ ${top.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} foi pra ${top.category} esse mês.`,
        tone: "neutral",
      });
    }
  }

  // 3) Padrão weekend vs weekday
  if (weekendAvg > 0 && weekdayAvg > 0) {
    const diff = ((weekendAvg - weekdayAvg) / weekdayAvg) * 100;
    if (Math.abs(diff) > 30) {
      if (diff > 0) {
        insights.push({
          id: "weekend-pattern",
          emoji: "🍻",
          title: `Gasta ${diff.toFixed(0)}% a mais no fim de semana`,
          detail: `Média: R$${weekendAvg.toFixed(0)} no fds vs R$${weekdayAvg.toFixed(0)} na semana.`,
          tone: "neutral",
        });
      } else {
        insights.push({
          id: "weekend-pattern",
          emoji: "💪",
          title: `Fim de semana mais econômico`,
          detail: `Média: R$${weekendAvg.toFixed(0)} no fds vs R$${weekdayAvg.toFixed(0)} na semana.`,
          tone: "good",
        });
      }
    }
  }

  // 4) Maior transação
  if (biggest) {
    const dStr = biggest.occurredAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
    insights.push({
      id: "biggest",
      emoji: "🏔️",
      title: `Maior gasto: R$ ${Number(biggest.amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
      detail: `${biggest.description} · ${dStr}`,
      tone: "neutral",
    });
  }

  // 5) Limite diário (se configurado)
  let dailyLimitInsight = null;
  if (prefs.dailyLimit) {
    const pct = (todayExpense / prefs.dailyLimit) * 100;
    if (pct >= 100) {
      dailyLimitInsight = {
        id: "daily-limit",
        emoji: "🚨",
        title: `Passou do limite diário`,
        detail: `R$ ${todayExpense.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} hoje · meta R$ ${prefs.dailyLimit.toLocaleString("pt-BR")}`,
        tone: "warn" as const,
      };
    } else if (pct >= 80) {
      dailyLimitInsight = {
        id: "daily-limit",
        emoji: "⚠️",
        title: `Perto do limite diário (${pct.toFixed(0)}%)`,
        detail: `R$ ${todayExpense.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} de R$ ${prefs.dailyLimit.toLocaleString("pt-BR")}`,
        tone: "warn" as const,
      };
    }
    if (dailyLimitInsight) insights.unshift(dailyLimitInsight);
  }

  return NextResponse.json({
    insights,
    todayExpense,
    dailyLimit: prefs.dailyLimit,
    dailyPct: prefs.dailyLimit ? (todayExpense / prefs.dailyLimit) * 100 : null,
  });
}
