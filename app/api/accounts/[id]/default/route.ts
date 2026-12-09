import { NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { accounts, transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq, isNull } from "drizzle-orm";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getOwnerId();
  const db = requireDb();
  // Garante só 1 default por usuário
  await db.update(accounts).set({ isDefault: false }).where(eq(accounts.userId, userId));
  await db.update(accounts).set({ isDefault: true }).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
  // Adota tx órfãs — saldo passa a refletir lançamentos antigos sem conta vinculada
  const adopted = await db
    .update(transactions)
    .set({ accountId: id })
    .where(and(eq(transactions.userId, userId), isNull(transactions.accountId)))
    .returning({ id: transactions.id });
  return NextResponse.json({ ok: true, adoptedOrphans: adopted.length });
}
