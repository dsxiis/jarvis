import { NextRequest, NextResponse } from "next/server";
import { oauthClient } from "@/lib/google/auth";
import { requireDb } from "@/lib/db/client";
import { oauthTokens } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";
import { and, eq } from "drizzle-orm";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "missing code" }, { status: 400 });

  const client = oauthClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.access_token || !tokens.refresh_token) {
    return NextResponse.json({ error: "no refresh_token returned — revogue o acesso e tente de novo" }, { status: 400 });
  }

  const userId = await getOwnerId();
  const db = requireDb();
  const expiresAt = new Date(tokens.expiry_date ?? Date.now() + 3600_000);

  const existing = await db
    .select()
    .from(oauthTokens)
    .where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.provider, "google")));

  if (existing.length > 0) {
    await db
      .update(oauthTokens)
      .set({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt,
        scope: tokens.scope,
        updatedAt: new Date(),
      })
      .where(eq(oauthTokens.id, existing[0].id));
  } else {
    await db.insert(oauthTokens).values({
      userId,
      provider: "google",
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt,
      scope: tokens.scope ?? null,
    });
  }

  return NextResponse.redirect(new URL("/calendario", req.url));
}
