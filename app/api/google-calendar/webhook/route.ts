import { NextRequest, NextResponse } from "next/server";
import { syncCalendar } from "@/lib/google/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Recebe push notifications do Google Calendar.
 * Google manda um POST vazio sempre que algo muda — a gente roda um sync incremental.
 */
export async function POST(req: NextRequest) {
  const token = req.headers.get("x-goog-channel-token");
  if (token !== process.env.GOOGLE_CALENDAR_WEBHOOK_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const userId = req.nextUrl.searchParams.get("u");
  if (!userId) return NextResponse.json({ error: "missing user" }, { status: 400 });

  // Async, sem bloquear o Google
  syncCalendar(userId).catch((e) => console.error("[gcal-webhook] sync failed:", e));
  return NextResponse.json({ ok: true });
}
