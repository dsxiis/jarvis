import { NextRequest, NextResponse } from "next/server";
import { processIncoming } from "@/lib/brain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  // Telegram envia um secret_token no header para validar
  const secret = req.headers.get("x-telegram-bot-api-secret-token");
  if (process.env.TELEGRAM_WEBHOOK_SECRET && secret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const update = await req.json();

  // Só nos importam mensagens de texto vindas do dono
  const message = update?.message;
  if (!message?.text) return NextResponse.json({ ok: true });

  const chatId = String(message.chat.id);

  // Aguarda o processamento (em serverless, background tasks são mortas).
  // Telegram aceita até ~60s de resposta no webhook.
  try {
    await processIncoming({
      channel: "telegram",
      fromIdentifier: chatId,
      text: message.text,
      receivedAt: new Date(message.date * 1000),
      raw: update,
      externalId: String(message.message_id),
    });
  } catch (e) {
    console.error("[telegram] processIncoming error:", e);
  }

  return NextResponse.json({ ok: true });
}
