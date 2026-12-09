import { NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions, tasks, calendarEvents, bills, accounts } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq, gte, lte, sql, desc, asc, isNull, or, inArray, ne } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await getOwnerId();
  const db = requireDb();

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  const weekEnd = new Date();
  weekEnd.setDate(weekEnd.getDate() + 7);

  // Mes inteiro (pra grid do calendário)
  const monthGridStart = new Date(monthStart);
  monthGridStart.setDate(1);
  const monthGridEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);

  const [monthTotals, allAccounts, recentTx, todaysTasks, todaysEvents, weekEvents, openBills, monthEvents] = await Promise.all([
    // Totais do mês
    db.select({ kind: transactions.kind, total: sql<string>`sum(${transactions.amount})::text` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, monthStart)))
      .groupBy(transactions.kind),
    // Contas (pra saldo total)
    db.select({ id: accounts.id, kind: accounts.kind, initialBalance: accounts.initialBalance })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.archived, false))),
    // 4 últimas transações
    db.select().from(transactions).where(eq(transactions.userId, userId)).orderBy(desc(transactions.occurredAt)).limit(4),
    // Tarefas pra hoje
    db.select().from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        eq(tasks.status, "open"),
        or(isNull(tasks.dueDate), lte(tasks.dueDate, todayEnd))
      ))
      .orderBy(asc(tasks.dueDate))
      .limit(5),
    // Eventos hoje
    db.select().from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, todayStart), lte(calendarEvents.startAt, todayEnd)))
      .orderBy(asc(calendarEvents.startAt)),
    // Próximos 7 dias (excluindo hoje)
    db.select().from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, todayEnd), lte(calendarEvents.startAt, weekEnd)))
      .orderBy(asc(calendarEvents.startAt))
      .limit(5),
    // Contas vencendo nessa semana
    db.select().from(bills)
      .where(and(eq(bills.userId, userId), eq(bills.status, "open"), lte(bills.dueDate, weekEnd)))
      .orderBy(asc(bills.dueDate))
      .limit(3),
    // Todos os eventos do mes corrente (pra grid do calendário)
    db.select().from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, monthGridStart), lte(calendarEvents.startAt, monthGridEnd)))
      .orderBy(asc(calendarEvents.startAt)),
  ]);

  const monthIncome = Number(monthTotals.find((r) => r.kind === "income")?.total ?? 0);
  const monthExpense = Number(monthTotals.find((r) => r.kind === "expense")?.total ?? 0);

  // Calcular saldo total das contas (excluindo cartões)
  const cashAccountIds: string[] = [];
  let initialSum = 0;
  for (const a of allAccounts) {
    if (a.kind !== "credit_card") {
      cashAccountIds.push(a.id);
      initialSum += Number(a.initialBalance);
    }
  }

  let totalCashBalance = initialSum;
  if (cashAccountIds.length > 0) {
    const flows = await db
      .select({ kind: transactions.kind, total: sql<string>`sum(${transactions.amount})::text` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.accountId, cashAccountIds)))
      .groupBy(transactions.kind);
    for (const r of flows) {
      if (r.kind === "income") totalCashBalance += Number(r.total ?? 0);
      else if (r.kind === "expense") totalCashBalance -= Number(r.total ?? 0);
    }
  }

  return NextResponse.json({
    monthIncome,
    monthExpense,
    totalCashBalance,
    recentTransactions: recentTx.map((t) => ({
      id: t.id,
      amount: Number(t.amount),
      kind: t.kind,
      description: t.description,
      category: t.category,
      occurredAt: t.occurredAt.toISOString(),
    })),
    todaysTasks: todaysTasks.map((t) => ({
      id: t.id, title: t.title, dueDate: t.dueDate?.toISOString() ?? null,
    })),
    todaysEvents: todaysEvents.map((e) => ({
      id: e.id, title: e.title, startAt: e.startAt.toISOString(), location: e.location,
    })),
    weekEvents: weekEvents.map((e) => ({
      id: e.id, title: e.title, startAt: e.startAt.toISOString(),
    })),
    openBills: openBills.map((b) => ({
      id: b.id, description: b.description, amount: Number(b.amount), dueDate: b.dueDate.toISOString().slice(0, 10),
    })),
    monthEvents: monthEvents.map((e) => ({
      id: e.id, title: e.title, startAt: e.startAt.toISOString(), endAt: e.endAt.toISOString(), location: e.location,
    })),
  });
}
