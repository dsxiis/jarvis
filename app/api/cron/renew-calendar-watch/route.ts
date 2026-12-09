import { NextRequest, NextResponse } from "next/server";
import { ensureWatch } from "@/lib/google/sync";
import { getOwnerId } from "@/lib/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = await getOwnerId();
  try {
    await ensureWatch(userId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[cron] renew watch failed", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
