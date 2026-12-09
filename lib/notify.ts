import type { ChannelKind } from "@/lib/owner";

export interface SendOptions {
  channel: ChannelKind;
  to: string;
  text: string;
}

export async function sendMessage({ channel, to, text }: SendOptions): Promise<void> {
  switch (channel) {
    case "telegram":
      return sendTelegram(to, text);
    case "discord":
      return sendDiscord(to, text);
    case "whatsapp":
      return sendWhatsApp(to, text);
  }
}

async function sendTelegram(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN not set");
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
  });
  if (!res.ok) {
    console.error("Telegram send failed", await res.text());
  }
}

async function sendDiscord(channelId: string, text: string) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new Error("DISCORD_BOT_TOKEN not set");
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify({ content: text }),
  });
  if (!res.ok) {
    console.error("Discord send failed", await res.text());
  }
}

async function sendWhatsApp(jid: string, text: string) {
  // The WhatsApp bot runs on Fly.io with Baileys. The Next.js app calls into the
  // bot's HTTP bridge to forward an outgoing message.
  const base = process.env.WHATSAPP_BRIDGE_URL;
  const secret = process.env.WHATSAPP_BRIDGE_SECRET;
  if (!base || !secret) {
    console.warn("[whatsapp] bridge not configured; skipping send");
    return;
  }
  const res = await fetch(`${base}/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
    body: JSON.stringify({ jid, text }),
  });
  if (!res.ok) {
    console.error("WhatsApp send failed", await res.text());
  }
}

/** Posta no canal Discord de auditoria (não-bloqueante). Respeita preferências. */
export async function discordAudit(channelEnv: string, text: string): Promise<void> {
  const channelId = process.env[channelEnv];
  if (!channelId) return;
  // Lazy import pra evitar ciclo (preferences → db → notify)
  try {
    const { getCachedPreferences } = await import("@/lib/preferences");
    const { getOwnerId } = await import("@/lib/owner");
    const userId = await getOwnerId();
    const prefs = await getCachedPreferences(userId);
    if (prefs.discordAudit === false) return;
    // transactionAudit controla especificamente os posts em #financeiro
    if (channelEnv === "DISCORD_CHANNEL_FINANCEIRO" && prefs.transactionAudit === false) return;
  } catch {
    // se falhar checar prefs, segue (não bloqueia audit)
  }
  try {
    await sendDiscord(channelId, text);
  } catch (e) {
    console.error("discordAudit failed", e);
  }
}
