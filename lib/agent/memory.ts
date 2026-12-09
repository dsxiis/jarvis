/**
 * Sistema de memória de longo prazo.
 *
 * - Tabela `memories` guarda fatos que a IA decidiu lembrar
 * - Antes de cada agente, injetamos contexto relevante (data de hoje + alta importância)
 * - Audit em #memoria no Discord
 */
import { requireDb } from "@/lib/db/client";
import { memories } from "@/lib/db/schema";
import { discordAudit } from "@/lib/notify";
import { and, eq, desc, gte, lt } from "drizzle-orm";

export interface MemoryRecord {
  id: string;
  content: string;
  kind: string;
  importance: string;
  remindYearly: string | null;
  remindOn: Date | null;
  tags: string[] | null;
}

/**
 * Busca memórias relevantes pra um turno do agente:
 * - Aniversários/datas que batem com hoje (MM-DD)
 * - Top N de alta importância (ativas, não-arquivadas)
 * - Datas únicas que batem com hoje
 */
export async function loadContextMemories(userId: string): Promise<MemoryRecord[]> {
  const db = requireDb();
  const today = new Date();
  const mmdd = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  // 1. Aniversários/datas anuais que batem com hoje
  const yearly = await db
    .select()
    .from(memories)
    .where(and(eq(memories.userId, userId), eq(memories.archived, false), eq(memories.remindYearly, mmdd)));

  // 2. Datas únicas que batem com hoje (mesmo dia/mês/ano)
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const oneOff = await db
    .select()
    .from(memories)
    .where(
      and(
        eq(memories.userId, userId),
        eq(memories.archived, false),
        gte(memories.remindOn, todayStart),
        lt(memories.remindOn, todayEnd)
      )
    );

  // 3. Top 12 memórias de alta importância (sempre relevantes)
  const high = await db
    .select()
    .from(memories)
    .where(and(eq(memories.userId, userId), eq(memories.archived, false), eq(memories.importance, "high")))
    .orderBy(desc(memories.createdAt))
    .limit(12);

  // 4. Top 8 médias mais recentes (contexto leve)
  const medium = await db
    .select()
    .from(memories)
    .where(and(eq(memories.userId, userId), eq(memories.archived, false), eq(memories.importance, "med")))
    .orderBy(desc(memories.createdAt))
    .limit(8);

  // Dedupe por id (yearly/oneOff podem aparecer em high tb)
  const seen = new Set<string>();
  const all: MemoryRecord[] = [];
  for (const m of [...yearly, ...oneOff, ...high, ...medium]) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    all.push({
      id: m.id,
      content: m.content,
      kind: m.kind,
      importance: m.importance,
      remindYearly: m.remindYearly,
      remindOn: m.remindOn,
      tags: m.tags,
    });
  }
  return all;
}

/**
 * Formata memórias como bloco de contexto pro system prompt do agente.
 * Datas que batem com hoje vêm primeiro e destacadas.
 */
export function formatMemoryContext(mems: MemoryRecord[]): string {
  if (mems.length === 0) return "";

  const today = new Date();
  const mmdd = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const todayMatches = mems.filter((m) => m.remindYearly === mmdd || isToday(m.remindOn));
  const rest = mems.filter((m) => !todayMatches.includes(m));

  const lines = ["# Memória sobre o usuário (use quando relevante)"];
  if (todayMatches.length > 0) {
    lines.push("");
    lines.push("**HOJE bate com essas memórias:**");
    todayMatches.forEach((m) => lines.push(`- ⭐ ${m.content}`));
  }
  if (rest.length > 0) {
    lines.push("");
    lines.push("**Outras memórias relevantes:**");
    rest.forEach((m) => lines.push(`- [${m.kind}, ${m.importance}] ${m.content}`));
  }
  lines.push("");
  lines.push("Use essas memórias só se forem relevantes pra mensagem atual. Não force.");
  return lines.join("\n");
}

function isToday(d: Date | null): boolean {
  if (!d) return false;
  const today = new Date();
  return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
}

export async function postMemoryAudit(action: "add" | "del" | "edit", content: string) {
  // Tenta canal dedicado primeiro, fallback pro #diario
  const envVar = process.env.DISCORD_CHANNEL_MEMORIA ? "DISCORD_CHANNEL_MEMORIA" : "DISCORD_CHANNEL_DIARIO";
  const emoji = action === "add" ? "🧠" : action === "del" ? "🗑️" : "✏️";
  await discordAudit(envVar, `${emoji} **memória**: ${content}`);
}
