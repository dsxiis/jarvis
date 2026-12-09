import { NextRequest, NextResponse } from "next/server";
import { requireDb } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import { getOwnerId } from "@/lib/owner";

export const runtime = "nodejs";

/**
 * Recebe extrato OFX ou CSV via FormData.
 * Parser básico — pra refinar conforme o seu banco.
 */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no file" }, { status: 400 });

  const text = await file.text();
  const ext = file.name.split(".").pop()?.toLowerCase();
  const userId = await getOwnerId();
  const db = requireDb();

  let parsed: { amount: number; description: string; date: Date; kind: "income" | "expense" }[] = [];
  if (ext === "ofx") parsed = parseOFX(text);
  else if (ext === "csv") parsed = parseCSV(text);
  else return NextResponse.json({ error: "unsupported format" }, { status: 400 });

  if (parsed.length === 0) return NextResponse.json({ inserted: 0 });

  await db.insert(transactions).values(
    parsed.map((p) => ({
      userId,
      amount: String(p.amount),
      kind: p.kind,
      description: p.description,
      occurredAt: p.date,
      source: "ofx" as const,
      sourceRef: file.name,
    }))
  );

  return NextResponse.json({ inserted: parsed.length });
}

function parseOFX(content: string) {
  const rows: { amount: number; description: string; date: Date; kind: "income" | "expense" }[] = [];
  const regex = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content)) !== null) {
    const block = m[1];
    const amtMatch = /<TRNAMT>([-\d.,]+)/.exec(block);
    const dateMatch = /<DTPOSTED>(\d{8})/.exec(block);
    const descMatch = /<MEMO>([^<\r\n]+)|<NAME>([^<\r\n]+)/.exec(block);
    if (!amtMatch || !dateMatch) continue;
    const amount = parseFloat(amtMatch[1].replace(",", "."));
    const date = new Date(
      Number(dateMatch[1].slice(0, 4)),
      Number(dateMatch[1].slice(4, 6)) - 1,
      Number(dateMatch[1].slice(6, 8))
    );
    const description = (descMatch?.[1] ?? descMatch?.[2] ?? "transação").trim();
    rows.push({
      amount: Math.abs(amount),
      description,
      date,
      kind: amount < 0 ? "expense" : "income",
    });
  }
  return rows;
}

function parseCSV(content: string) {
  const rows: { amount: number; description: string; date: Date; kind: "income" | "expense" }[] = [];
  const lines = content.split(/\r?\n/).filter(Boolean);
  for (const line of lines.slice(1)) {
    // formato comum: data,descricao,valor
    const parts = line.split(/[,;]/).map((p) => p.trim());
    if (parts.length < 3) continue;
    const [dateStr, description, amountStr] = parts;
    const amount = parseFloat(amountStr.replace(/[^\d.,-]/g, "").replace(",", "."));
    if (isNaN(amount)) continue;
    const date = parseDate(dateStr);
    if (!date) continue;
    rows.push({
      amount: Math.abs(amount),
      description,
      date,
      kind: amount < 0 ? "expense" : "income",
    });
  }
  return rows;
}

function parseDate(s: string): Date | null {
  // DD/MM/YYYY ou YYYY-MM-DD
  const ddmm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (ddmm) return new Date(Number(ddmm[3]), Number(ddmm[2]) - 1, Number(ddmm[1]));
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return null;
}
