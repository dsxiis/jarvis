import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { accounts, transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AccountSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["checking", "credit_card", "cash", "savings"]),
  initialBalance: z.coerce.number().default(0),
  creditLimit: z.coerce.number().nullable().optional(),
  closeDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  color: z.string().nullable().optional(),
  brand: z.string().nullable().optional(),
});

export async function GET() {
  const userId = await getOwnerId();
  const db = requireDb();
  const rows = await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.archived, false)));
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const userId = await getOwnerId();
  const db = requireDb();
  const body = AccountSchema.parse(await req.json());

  // Se for a 1ª conta NÃO-cartão (e ainda não tem default), já entra como padrão
  // e adota as transações órfãs (accountId IS NULL) — senão o saldo nunca reflete elas.
  const isCard = body.kind === "credit_card";
  let shouldBeDefault = false;
  if (!isCard) {
    const [existingDefault] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.isDefault, true), eq(accounts.archived, false), ne(accounts.kind, "credit_card")))
      .limit(1);
    shouldBeDefault = !existingDefault;
  }

  const [row] = await db.insert(accounts).values({
    userId,
    name: body.name,
    kind: body.kind,
    initialBalance: String(body.initialBalance),
    creditLimit: body.creditLimit != null ? String(body.creditLimit) : null,
    closeDay: body.closeDay ?? null,
    dueDay: body.dueDay ?? null,
    color: body.color ?? null,
    brand: body.brand ?? null,
    isDefault: shouldBeDefault,
  }).returning();

  if (shouldBeDefault) {
    await db
      .update(transactions)
      .set({ accountId: row.id })
      .where(and(eq(transactions.userId, userId), isNull(transactions.accountId)));
  }

  return NextResponse.json(row);
}
