import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/owner";
import { getPreferences, updatePreferences, invalidatePreferenceCache } from "@/lib/preferences";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PrefsSchema = z.object({
  morningReport: z.boolean().optional(),
  botConfirmations: z.boolean().optional(),
  discordAudit: z.boolean().optional(),
  animations: z.boolean().optional(),
  cardLimitAlert: z.boolean().optional(),
  transactionAudit: z.boolean().optional(),
  hybridCategory: z.boolean().optional(),
  showInsights: z.boolean().optional(),
  dailyLimit: z.number().positive().nullable().optional(),
});

export async function GET() {
  const userId = await getOwnerId();
  const prefs = await getPreferences(userId);
  return NextResponse.json(prefs);
}

export async function POST(req: NextRequest) {
  const userId = await getOwnerId();
  const body = PrefsSchema.parse(await req.json());
  const updated = await updatePreferences(userId, body);
  invalidatePreferenceCache();
  return NextResponse.json(updated);
}
