import { NextRequest, NextResponse } from "next/server";

/**
 * Helper endpoint: chame com GET pra registrar o webhook do Telegram no seu deploy.
 * Ex: curl https://seu-site.vercel.app/api/telegram/set-webhook
 * Só funciona se TELEGRAM_BOT_TOKEN e NEXT_PUBLIC_SITE_URL tiverem setados.
 */
export async function GET(req: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  if (!token || !base) return NextResponse.json({ error: "missing env" }, { status: 400 });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";

  const url = `${base}/api/telegram/webhook`;
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, secret_token: secret, allowed_updates: ["message"] }),
  });
  return NextResponse.json(await res.json());
}
