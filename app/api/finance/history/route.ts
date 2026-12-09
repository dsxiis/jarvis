import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq, gte, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/finance/history?months=12
 * Retorna agregação mensal (entradas / saídas / saldo) dos últimos N meses
 * + top categorias por mês + comparação com mês anterior.
 */
export async function GET(req: NextRequest) {
  const userId = await getOwnerId();
  const db = requireDb();
  const months = Math.min(24, Math.max(3, Number(req.nextUrl.searchParams.get("months") ?? 12)));

  const now = new Date();
  const cutoff = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

  // Totais por mês e tipo
  const rows = await db
    .select({
      month: sql<string>`to_char(${transactions.occurredAt} at time zone 'America/Sao_Paulo', 'YYYY-MM')`,
      kind: transactions.kind,
      total: sql<string>`sum(${transactions.amount})::text`,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, cutoff)))
    .groupBy(sql`1`, transactions.kind)
    .orderBy(sql`1`);

  // Top categoria de saída por mês
  const catRows = await db
    .select({
      month: sql<string>`to_char(${transactions.occurredAt} at time zone 'America/Sao_Paulo', 'YYYY-MM')`,
      category: transactions.category,
      total: sql<string>`sum(${transactions.amount})::text`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, cutoff)
      )
    )
    .groupBy(sql`1`, transactions.category);

  // Constrói grid completo (mesmo se mês não teve transação)
  const monthsList: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthsList.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  const data = monthsList.map((m) => {
    const income = Number(rows.find((r) => r.month === m && r.kind === "income")?.total ?? 0);
    const expense = Number(rows.find((r) => r.month === m && r.kind === "expense")?.total ?? 0);
    const categoryTotals = catRows
      .filter((r) => r.month === m)
      .map((r) => ({ category: r.category, total: Number(r.total ?? 0) }))
      .sort((a, b) => b.total - a.total);
    const topCategory = categoryTotals[0] ?? null;

    return {
      month: m,
      income,
      expense,
      balance: income - expense,
      topCategory: topCategory ? { category: topCategory.category, total: topCategory.total } : null,
    };
  });

  // Métricas comparativas (vs mês anterior)
  const currentMonth = data[data.length - 1];
  const previousMonth = data[data.length - 2];
  let delta: null | {
    incomePct: number | null;
    expensePct: number | null;
    expenseDiff: number;
    direction: "up" | "down" | "flat";
  } = null;
  if (previousMonth) {
    const incomePct = previousMonth.income > 0 ? ((currentMonth.income - previousMonth.income) / previousMonth.income) * 100 : null;
    const expensePct = previousMonth.expense > 0 ? ((currentMonth.expense - previousMonth.expense) / previousMonth.expense) * 100 : null;
    const expenseDiff = currentMonth.expense - previousMonth.expense;
    const direction = expensePct == null ? "flat" : expensePct > 1 ? "up" : expensePct < -1 ? "down" : "flat";
    delta = { incomePct, expensePct, expenseDiff, direction };
  }

  return NextResponse.json({ months: data, delta });
}
