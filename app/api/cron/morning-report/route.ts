import { NextRequest, NextResponse } from "next/server";
import { buildMorningReport } from "@/lib/modules/report";
import { getOwnerId } from "@/lib/owner";
import { getPreferences } from "@/lib/preferences";
import { sendMessage, discordAudit } from "@/lib/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  // Vercel cron envia Authorization: Bearer ${CRON_SECRET}
  const auth = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const userId = await getOwnerId();

  // Respeita preferência do usuário — se desligado, sai sem enviar
  const prefs = await getPreferences(userId);
  if (prefs.morningReport === false) {
    return NextResponse.json({ skipped: true, reason: "morning report disabled by user" });
  }

  const report = await buildMorningReport(userId);

  // Entrega ativa: Telegram + WhatsApp
  const tasks: Promise<unknown>[] = [];
  if (process.env.OWNER_TELEGRAM_ID) {
    tasks.push(sendMessage({ channel: "telegram", to: process.env.OWNER_TELEGRAM_ID, text: report }));
  }
  if (process.env.OWNER_WHATSAPP_JID) {
    tasks.push(sendMessage({ channel: "whatsapp", to: process.env.OWNER_WHATSAPP_JID, text: report }));
  }
  // Log no canal #diario do Discord
  tasks.push(discordAudit("DISCORD_CHANNEL_DIARIO", report));

  await Promise.allSettled(tasks);
  return NextResponse.json({ ok: true });
}
