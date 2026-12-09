import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { discordAudit } from "@/lib/notify";
import { brl } from "@/lib/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

export const runtime = "nodejs";

const PatchSchema = z.object({
  amount: z.coerce.number().positive().optional(),
  description: z.string().optional(),
  category: z.string().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  kind: z.enum(["income", "expense"]).optional(),
  date: z.string().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getOwnerId();
  const db = requireDb();
  const body = PatchSchema.parse(await req.json());
  const updates: Record<string, unknown> = {};
  if (body.amount !== undefined) updates.amount = String(body.amount);
  if (body.description) updates.description = body.description;
  if (body.category !== undefined) updates.category = body.category;
  if (body.accountId !== undefined) updates.accountId = body.accountId;
  if (body.kind) updates.kind = body.kind;
  if (body.date) updates.occurredAt = new Date(body.date + "T12:00:00Z");
  await db.update(transactions).set(updates).where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getOwnerId();
  const db = requireDb();
  const [row] = await db.select().from(transactions).where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
  if (!row) return NextResponse.json({ ok: false }, { status: 404 });
  await db.delete(transactions).where(eq(transactions.id, id));
  const sign = row.kind === "income" ? "+" : "-";
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🖥️ via site: removida ${sign}${brl(Number(row.amount))} ${row.description}`);
  return NextResponse.json({ ok: true });
}
