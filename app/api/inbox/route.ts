import { NextRequest, NextResponse } from "next/server";
import { processIncoming } from "@/lib/brain";
import type { ChannelKind } from "@/lib/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Endpoint genérico usado pelos bots persistentes (Fly.io: WhatsApp + Discord)
 * pra entregar mensagens que entraram. Autenticado com bearer compartilhado.
 *
 * Payload:
 *   { channel: "whatsapp" | "discord", from: string, text: string, externalId?: string }
 */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const secret = process.env.WHATSAPP_BRIDGE_SECRET; // mesmo secret pros 2 bots
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const channel = body.channel as ChannelKind;
  if (!["whatsapp", "discord"].includes(channel)) {
    return NextResponse.json({ error: "invalid channel" }, { status: 400 });
  }

  await processIncoming({
    channel,
    fromIdentifier: String(body.from),
    text: String(body.text),
    receivedAt: new Date(),
    raw: body,
    externalId: body.externalId,
  });

  return NextResponse.json({ ok: true });
}
