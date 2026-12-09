import { NextRequest, NextResponse } from "next/server";

/**
 * Stub: o bot do Discord roda como processo persistente no Fly.io (junto do WhatsApp)
 * e usa o gateway (websocket) pra receber mensagens em qualquer canal. Ele encaminha
 * pra rota /api/inbox.
 *
 * Esse endpoint fica como placeholder pra slash commands (Interactions) caso queira
 * habilitar no futuro. Hoje só responde PING.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body?.type === 1) return NextResponse.json({ type: 1 });
  } catch {
    // ignore
  }
  return NextResponse.json({ ok: true });
}
