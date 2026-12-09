import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

export const runtime = "nodejs";

const PatchSchema = z.object({
  name: z.string().min(1).optional(),
  kind: z.enum(["checking", "credit_card", "cash", "savings"]).optional(),
  initialBalance: z.coerce.number().optional(),
  creditLimit: z.coerce.number().nullable().optional(),
  closeDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  color: z.string().nullable().optional(),
  brand: z.string().nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getOwnerId();
  const db = requireDb();
  const body = PatchSchema.parse(await req.json());
  const updates: Record<string, unknown> = {};
  if (body.name) updates.name = body.name;
  if (body.kind) updates.kind = body.kind;
  if (body.initialBalance !== undefined) updates.initialBalance = String(body.initialBalance);
  if (body.creditLimit !== undefined) updates.creditLimit = body.creditLimit != null ? String(body.creditLimit) : null;
  if (body.closeDay !== undefined) updates.closeDay = body.closeDay;
  if (body.dueDay !== undefined) updates.dueDay = body.dueDay;
  if (body.color !== undefined) updates.color = body.color;
  if (body.brand !== undefined) updates.brand = body.brand;
  await db.update(accounts).set(updates).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getOwnerId();
  const db = requireDb();
  await db.update(accounts).set({ archived: true }).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
  return NextResponse.json({ ok: true });
}
