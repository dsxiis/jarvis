import { NextResponse } from "next/server";
import { oauthClient, SCOPES } from "@/lib/google/auth";

export const runtime = "nodejs";

export async function GET() {
  const client = oauthClient();
  const url = client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });
  return NextResponse.redirect(url);
}
