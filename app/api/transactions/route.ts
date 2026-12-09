import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import { getOwnerId, getDefaultAccountId } from "@/lib/owner";
import { discordAudit } from "@/lib/notify";
import { brl } from "@/lib/utils";
import { checkLimitsAndAlert } from "@/lib/agent/alerts";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TxSchema = z.object({
  amount: z.coerce.number().positive(),
  kind: z.enum(["income", "expense"]),
  description: z.string().min(1),
  category: z.string().optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
  date: z.string().optional(), // YYYY-MM-DD
});

export async function POST(req: NextRequest) {
  const userId = await getOwnerId();
  const db = requireDb();
  const body = TxSchema.parse(await req.json());
  const occurredAt = body.date ? new Date(body.date + "T12:00:00Z") : new Date();
  const finalAccountId = body.accountId ?? (await getDefaultAccountId(userId));
  const [row] = await db.insert(transactions).values({
    userId,
    amount: String(body.amount),
    kind: body.kind,
    description: body.description,
    category: body.category ?? null,
    accountId: finalAccountId,
    occurredAt,
    source: "manual",
  }).returning();
  const sign = body.kind === "income" ? "+" : "-";
  await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🖥️ via site: ${sign}${brl(body.amount)} · ${body.description}`);

  // Alerta em tempo real (limite diário / cartão > 80%) — só pra gastos
  if (body.kind === "expense") {
    checkLimitsAndAlert(userId, finalAccountId ?? null).catch((e) => console.error("alerts failed", e));
  }

  return NextResponse.json(row);
}
