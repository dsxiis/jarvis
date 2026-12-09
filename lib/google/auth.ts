import { google } from "googleapis";
import { requireDb } from "@/lib/db/client";
import { oauthTokens } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

export function oauthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirect = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirect) throw new Error("Google OAuth not configured");
  return new google.auth.OAuth2(clientId, clientSecret, redirect);
}

export const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export async function getCalendarClient(userId: string) {
  const db = requireDb();
  const [row] = await db
    .select()
    .from(oauthTokens)
    .where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.provider, "google")));
  if (!row) throw new Error("Google not connected — visite /api/google-calendar/oauth/start");

  const auth = oauthClient();
  auth.setCredentials({
    access_token: row.accessToken,
    refresh_token: row.refreshToken,
    expiry_date: row.expiresAt.getTime(),
  });

  // Auto-refresh: a lib do google faz isso e dispara 'tokens' event
  auth.on("tokens", async (tokens) => {
    const updates: Partial<typeof row> = {};
    if (tokens.access_token) updates.accessToken = tokens.access_token;
    if (tokens.refresh_token) updates.refreshToken = tokens.refresh_token;
    if (tokens.expiry_date) updates.expiresAt = new Date(tokens.expiry_date);
    if (Object.keys(updates).length > 0) {
      await db.update(oauthTokens).set({ ...updates, updatedAt: new Date() }).where(eq(oauthTokens.id, row.id));
    }
  });

  return google.calendar({ version: "v3", auth });
}
