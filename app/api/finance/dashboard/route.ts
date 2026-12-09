import { NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions, bills, subscriptions, accounts } from "@/lib/db/schema";
import { getOwnerId, getDefaultAccountId } from "@/lib/owner";
import { and, eq, gte, lte, sql, desc, asc, isNull } from "drizzle-orm";
import { billingCycle, invoiceSummary } from "@/lib/finance/invoice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await getOwnerId();
  const db = requireDb();

  // Início do mês no fuso BRT (server roda em UTC)
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const monthStart = new Date(todayStr.slice(0, 8) + "01T00:00:00-03:00");

  const last30Days = new Date(Date.now() - 30 * 86_400_000);

  // Transferências e ajustes de baseline não são entrada/saída de verdade — fora dos agregados
  const notTransfer = sql`${transactions.category} is distinct from 'transferência' and ${transactions.category} is distinct from 'ajuste de fatura'`;

  const [byCat, byDay, recent, openBills, activeSubs, all30d, allAccounts] = await Promise.all([
    db
      .select({
        category: transactions.category,
        total: sql<string>`sum(${transactions.amount})::text`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.kind, "expense"),
          gte(transactions.occurredAt, monthStart),
          notTransfer
        )
      )
      .groupBy(transactions.category),
    db
      .select({
        day: sql<string>`to_char(${transactions.occurredAt} at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')`,
        kind: transactions.kind,
        total: sql<string>`sum(${transactions.amount})::text`,
      })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, last30Days), notTransfer))
      .groupBy(sql`1`, transactions.kind)
      .orderBy(sql`1`),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.occurredAt))
      .limit(10),
    db.select().from(bills).where(and(eq(bills.userId, userId), eq(bills.status, "open"))).orderBy(asc(bills.dueDate)),
    db.select().from(subscriptions).where(and(eq(subscriptions.userId, userId), eq(subscriptions.active, true))),
    db
      .select({ kind: transactions.kind, total: sql<string>`sum(${transactions.amount})::text` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, monthStart), notTransfer))
      .groupBy(transactions.kind),
    db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.archived, false))),
  ]);

  const income = Number(all30d.find((r) => r.kind === "income")?.total ?? 0);
  const expense = Number(all30d.find((r) => r.kind === "expense")?.total ?? 0);

  // ===== Cards: calcular fatura atual de cada cartão =====
  const cards = allAccounts.filter((a) => a.kind === "credit_card");
  const cardSummaries = await Promise.all(
    cards.map(async (card) => {
      const closeDay = card.closeDay ?? 1;
      const cycle = billingCycle(closeDay);
      const [{ total }] = await db
        .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, card.id),
            eq(transactions.kind, "expense"),
            gte(transactions.occurredAt, cycle.start),
            lte(transactions.occurredAt, cycle.end)
          )
        );
      const used = Number(total ?? 0);
      const limit = card.creditLimit !== null ? Number(card.creditLimit) : null;
      const summary = invoiceSummary(used, limit, cycle);
      return {
        id: card.id,
        name: card.name,
        color: card.color,
        brand: card.brand,
        limit,
        used: summary.used,
        remaining: summary.remaining,
        pct: summary.pct,
        closeDay: card.closeDay,
        dueDay: card.dueDay,
        cycleStart: cycle.start.toISOString().slice(0, 10),
        cycleEnd: cycle.end.toISOString().slice(0, 10),
      };
    })
  );

  // ===== Contas correntes/caixa: saldo = inicial + entradas - saídas vinculadas =====
  const cashAccounts = allAccounts.filter((a) => a.kind !== "credit_card");
  const cashSummaries = await Promise.all(
    cashAccounts.map(async (acc) => {
      const [{ inflow }] = await db
        .select({ inflow: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, acc.id),
            eq(transactions.kind, "income")
          )
        );
      const [{ outflow }] = await db
        .select({ outflow: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, acc.id),
            eq(transactions.kind, "expense")
          )
        );
      const balance = Number(acc.initialBalance) + Number(inflow ?? 0) - Number(outflow ?? 0);
      return {
        id: acc.id, name: acc.name, kind: acc.kind, balance,
        initial: Number(acc.initialBalance), isDefault: acc.isDefault,
      };
    })
  );

  // Transações sem conta vinculada (accountId IS NULL) também contam pro saldo —
  // senão entrada/saída registrada antes de criar conta some do "Saldo".
  const [{ orphanIncome }] = await db
    .select({ orphanIncome: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.kind, "income"), isNull(transactions.accountId)));
  const [{ orphanExpense }] = await db
    .select({ orphanExpense: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.kind, "expense"), isNull(transactions.accountId)));
  const orphanBalance = Number(orphanIncome ?? 0) - Number(orphanExpense ?? 0);

  // Saldo "gastável" = contas correntes/dinheiro (+ órfãs). Caixinha/cofre (savings)
  // é dinheiro GUARDADO — sai do saldão e aparece à parte, igual Nubank.
  const spendableBalance =
    cashSummaries.filter((a) => a.kind !== "savings").reduce((s, a) => s + a.balance, 0) + orphanBalance;
  const reservedBalance = cashSummaries.filter((a) => a.kind === "savings").reduce((s, a) => s + a.balance, 0);
  const totalCashBalance = spendableBalance;
  const defaultAccountId = await getDefaultAccountId(userId);

  return NextResponse.json({
    monthIncome: income,
    monthExpense: expense,
    monthBalance: income - expense,
    byCategory: byCat.map((r) => ({ category: r.category, total: Number(r.total ?? 0) })).sort((a, b) => b.total - a.total),
    cashflow: byDay.map((r) => ({ day: r.day, kind: r.kind, total: Number(r.total ?? 0) })),
    recentTransactions: recent.map((t) => ({
      id: t.id,
      amount: Number(t.amount),
      kind: t.kind,
      description: t.description,
      category: t.category,
      accountId: t.accountId,
      occurredAt: t.occurredAt.toISOString(),
    })),
    openBills: openBills.map((b) => ({
      id: b.id, description: b.description, amount: Number(b.amount),
      dueDate: b.dueDate.toISOString().slice(0, 10), recurrence: b.recurrence,
    })),
    activeSubs: activeSubs.map((s) => ({
      id: s.id, name: s.name, amount: Number(s.amount), chargeDay: s.chargeDay,
    })),
    subsMonthly: activeSubs.reduce((acc, s) => acc + Number(s.amount), 0),
    cards: cardSummaries,
    cashAccounts: cashSummaries,
    totalCashBalance,
    reservedBalance,
    defaultAccountId,
    allAccounts: allAccounts.map((a) => ({
      id: a.id, name: a.name, kind: a.kind,
      creditLimit: a.creditLimit !== null ? Number(a.creditLimit) : null,
      closeDay: a.closeDay, dueDay: a.dueDay, color: a.color,
      initialBalance: Number(a.initialBalance), isDefault: a.isDefault,
    })),
  });
}
