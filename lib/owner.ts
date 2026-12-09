import { requireDb } from "@/lib/db/client";
import { users, accounts } from "@/lib/db/schema";
import { and, eq, desc, ne } from "drizzle-orm";

let cached: string | null = null;

/**
 * Resolves the single owner's user.id, creating the row if it doesn't exist.
 * Single-user MVP: identified by OWNER_EMAIL env var.
 */
export async function getOwnerId(): Promise<string> {
  if (cached) return cached;
  const db = requireDb();
  const email = process.env.OWNER_EMAIL;
  if (!email) throw new Error("OWNER_EMAIL not configured");

  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    cached = existing[0].id;
    return cached;
  }
  const [created] = await db.insert(users).values({ email, name: process.env.OWNER_NAME ?? null }).returning();
  cached = created.id;
  return cached;
}

/**
 * Pega a conta padrão pra vincular receitas/gastos sem destino explícito.
 * Prioridade: is_default = true > primeira checking > primeira cash/savings > null.
 * NUNCA cai em credit_card: cartão recebe gasto da fatura, não saldo em caixa.
 */
export async function getDefaultAccountId(userId: string): Promise<string | null> {
  const db = requireDb();
  const explicit = await db
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.isDefault, true),
        eq(accounts.archived, false),
        ne(accounts.kind, "credit_card")
      )
    )
    .limit(1);
  if (explicit.length > 0) return explicit[0].id;

  const checking = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.kind, "checking"), eq(accounts.archived, false)))
    .orderBy(desc(accounts.createdAt))
    .limit(1);
  if (checking.length > 0) return checking[0].id;

  const cashOrSavings = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.archived, false), ne(accounts.kind, "credit_card")))
    .orderBy(desc(accounts.createdAt))
    .limit(1);
  return cashOrSavings[0]?.id ?? null;
}

export type ChannelKind = "telegram" | "discord" | "whatsapp";

export function isOwnerFromChannel(channel: ChannelKind, fromIdentifier: string): boolean {
  switch (channel) {
    case "telegram":
      return fromIdentifier === process.env.OWNER_TELEGRAM_ID;
    case "discord":
      return fromIdentifier === process.env.OWNER_DISCORD_ID;
    case "whatsapp":
      return fromIdentifier === process.env.OWNER_WHATSAPP_JID;
  }
}
