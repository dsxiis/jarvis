import { requireDb } from "@/lib/db/client";
import { transactions, bills, subscriptions } from "@/lib/db/schema";
import { brl } from "@/lib/utils";
import { discordAudit } from "@/lib/notify";
import { and, eq, gte, sql, desc, ilike, or } from "drizzle-orm";
import { z } from "zod";

const TxEntities = z.object({
  amount: z.coerce.number().positive(),
  description: z.string().min(1),
  category: z.string().optional(),
  date: z.string().optional(), // ISO YYYY-MM-DD
  kind: z.enum(["income", "expense"]).optional(),
});

export async function addTransactionFromNlu(
  userId: string,
  rawText: string,
  entities: Record<string, unknown>
): Promise<string> {
  const e = TxEntities.parse(entities);
  const kind = e.kind ?? inferKind(rawText);
  const occurredAt = e.date ? new Date(e.date + "T12:00:00Z") : new Date();
  const db = requireDb();

  const [row] = await db
    .insert(transactions)
    .values({
      userId,
      amount: String(e.amount),
      kind,
      description: e.description,
      category: e.category,
      occurredAt,
      source: "msg",
      rawInput: rawText,
    })
    .returning();

  const emoji = kind === "income" ? "💰" : "💸";
  const sign = kind === "income" ? "+" : "-";
  const summary = `${emoji} ${sign}${brl(e.amount)} · ${e.description}${e.category ? ` _(${e.category})_` : ""}`;
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", summary);

  return `anotado: ${sign}${brl(e.amount)} em ${e.description}${e.category ? ` (${e.category})` : ""}`;
}

function inferKind(text: string): "income" | "expense" {
  const t = text.toLowerCase();
  const incomeKeywords = ["recebi", "ganhei", "salário", "salario", "freela", "pix recebido", "entrou", "depósito", "deposito"];
  return incomeKeywords.some((k) => t.includes(k)) ? "income" : "expense";
}

const BillEntities = z.object({
  description: z.string().min(1),
  amount: z.coerce.number().positive(),
  date: z.string(), // ISO YYYY-MM-DD
  recurrence: z.string().optional(),
});

export async function addBillFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = BillEntities.parse(entities);
  const db = requireDb();
  const [row] = await db
    .insert(bills)
    .values({
      userId,
      description: e.description,
      amount: String(e.amount),
      dueDate: new Date(e.date + "T12:00:00Z"),
      recurrence: e.recurrence,
    })
    .returning();
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `📅 conta: ${e.description} ${brl(e.amount)} vence ${e.date}`);
  return `conta cadastrada: ${e.description} ${brl(e.amount)} vence ${e.date}`;
}

const SubEntities = z.object({
  name: z.string().min(1),
  amount: z.coerce.number().positive(),
  chargeDay: z.coerce.number().int().min(1).max(31),
});

export async function addSubscriptionFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = SubEntities.parse(entities);
  const db = requireDb();
  await db.insert(subscriptions).values({
    userId,
    name: e.name,
    amount: String(e.amount),
    chargeDay: e.chargeDay,
  });
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🔁 assinatura: ${e.name} ${brl(e.amount)} todo dia ${e.chargeDay}`);
  return `assinatura cadastrada: ${e.name} ${brl(e.amount)} todo dia ${e.chargeDay}`;
}

export async function queryBalance(userId: string): Promise<string> {
  const db = requireDb();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const rows = await db
    .select({ kind: transactions.kind, total: sql<string>`sum(${transactions.amount})` })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, monthStart)))
    .groupBy(transactions.kind);

  const income = Number(rows.find((r) => r.kind === "income")?.total ?? 0);
  const expense = Number(rows.find((r) => r.kind === "expense")?.total ?? 0);

  return `*este mês*\nentradas: ${brl(income)}\nsaídas: ${brl(expense)}\nbalanço: ${brl(income - expense)}`;
}

export async function querySubscriptions(userId: string): Promise<string> {
  const db = requireDb();
  const subs = await db.select().from(subscriptions).where(and(eq(subscriptions.userId, userId), eq(subscriptions.active, true)));
  if (subs.length === 0) return "nenhuma assinatura ativa.";
  return ["*assinaturas ativas*", ...subs.map((s) => `• ${s.name} — ${brl(Number(s.amount))} dia ${s.chargeDay}`)].join("\n");
}

export async function queryBills(userId: string): Promise<string> {
  const db = requireDb();
  const open = await db
    .select()
    .from(bills)
    .where(and(eq(bills.userId, userId), eq(bills.status, "open")))
    .orderBy(bills.dueDate);
  if (open.length === 0) return "nenhuma conta pendente.";
  return ["*contas a pagar*", ...open.map((b) => `• ${b.description} — ${brl(Number(b.amount))} vence ${b.dueDate.toISOString().slice(0, 10)}`)].join("\n");
}

// ============ DELETE / EDIT / PAY ============

const QueryEntities = z.object({ query: z.string().min(1) });

export async function deleteTransactionFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, userId), ilike(transactions.description, `%${e.query}%`)))
    .orderBy(desc(transactions.occurredAt))
    .limit(1);
  if (found.length === 0) return `não achei transação com "${e.query}".`;
  const tx = found[0];
  await db.delete(transactions).where(eq(transactions.id, tx.id));
  const sign = tx.kind === "income" ? "+" : "-";
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🗑️ removido: ${sign}${brl(Number(tx.amount))} ${tx.description}`);
  return `removido: ${sign}${brl(Number(tx.amount))} ${tx.description}`;
}

export async function deleteBillFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(bills)
    .where(and(eq(bills.userId, userId), ilike(bills.description, `%${e.query}%`)))
    .limit(1);
  if (found.length === 0) return `não achei conta com "${e.query}".`;
  const row = found[0];
  await db.delete(bills).where(eq(bills.id, row.id));
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🗑️ conta removida: ${row.description}`);
  return `conta removida: ${row.description}`;
}

export async function deleteSubscriptionFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), ilike(subscriptions.name, `%${e.query}%`)))
    .limit(1);
  if (found.length === 0) return `não achei assinatura "${e.query}".`;
  const row = found[0];
  await db.update(subscriptions).set({ active: false }).where(eq(subscriptions.id, row.id));
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `❌ assinatura cancelada: ${row.name}`);
  return `assinatura ${row.name} marcada como cancelada.`;
}

export async function payBillFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(bills)
    .where(and(eq(bills.userId, userId), eq(bills.status, "open"), ilike(bills.description, `%${e.query}%`)))
    .limit(1);
  if (found.length === 0) return `não achei conta aberta com "${e.query}".`;
  const row = found[0];
  await db.update(bills).set({ status: "paid", paidAt: new Date() }).where(eq(bills.id, row.id));
  // também grava transação correspondente
  await db.insert(transactions).values({
    userId,
    amount: row.amount,
    kind: "expense",
    description: row.description,
    category: "contas",
    occurredAt: new Date(),
    source: "manual",
  });
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `✅ paga: ${row.description} — ${brl(Number(row.amount))}`);
  return `marcada como paga: ${row.description} — ${brl(Number(row.amount))}`;
}

const EditTxEntities = z.object({
  query: z.string().min(1),
  newAmount: z.coerce.number().positive().optional(),
  newDescription: z.string().optional(),
  newCategory: z.string().optional(),
});

export async function editTransactionFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = EditTxEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, userId), ilike(transactions.description, `%${e.query}%`)))
    .orderBy(desc(transactions.occurredAt))
    .limit(1);
  if (found.length === 0) return `não achei transação com "${e.query}".`;
  const tx = found[0];

  const updates: Partial<typeof tx> = {};
  if (e.newAmount !== undefined) updates.amount = String(e.newAmount);
  if (e.newDescription) updates.description = e.newDescription;
  if (e.newCategory) updates.category = e.newCategory;
  if (Object.keys(updates).length === 0) return "nada pra mudar — me fala o novo valor, descrição ou categoria.";

  await db.update(transactions).set(updates).where(eq(transactions.id, tx.id));
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `✏️ editado: ${tx.description} → ${JSON.stringify(updates)}`);
  return `atualizado: ${tx.description}${updates.amount ? ` (novo valor ${brl(Number(updates.amount))})` : ""}${updates.description ? ` → "${updates.description}"` : ""}`;
}
