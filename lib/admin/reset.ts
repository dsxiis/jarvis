/**
 * Reset total: zera tabelas de dados + apaga mensagens dos canais Discord.
 * Preserva users, oauth_tokens (auth Google fica), e secrets.
 *
 * Trigger via:
 *  - CLI: `npx tsx scripts/reset-all.ts`
 *  - Telegram/Discord: "formatação geral"
 */
import { requireDb } from "@/lib/db/client";
import { sql } from "drizzle-orm";

const TABLES_TO_TRUNCATE = [
  "nlu_decisions",
  "messages_log",
  "transactions",
  "bills",
  "subscriptions",
  "tasks",
  "notes",
  "calendar_events",
  "calendar_blocks",
  "calendar_watches",
  "memories",
  "accounts",
];

const DISCORD_CHANNEL_ENVS = [
  "DISCORD_CHANNEL_FINANCEIRO",
  "DISCORD_CHANNEL_TAREFAS",
  "DISCORD_CHANNEL_CALENDAR",
  "DISCORD_CHANNEL_NOTAS",
  "DISCORD_CHANNEL_DIARIO",
  "DISCORD_CHANNEL_MEMORIA",
];

export interface ResetReport {
  tablesCleared: string[];
  discordMessagesDeleted: number;
  errors: string[];
}

export async function resetAll(): Promise<ResetReport> {
  const report: ResetReport = { tablesCleared: [], discordMessagesDeleted: 0, errors: [] };
  const db = requireDb();

  for (const t of TABLES_TO_TRUNCATE) {
    try {
      await db.execute(sql.raw(`TRUNCATE TABLE "${t}" CASCADE`));
      report.tablesCleared.push(t);
    } catch (e) {
      report.errors.push(`${t}: ${(e as Error).message}`);
    }
  }

  const token = process.env.DISCORD_BOT_TOKEN;
  if (token) {
    for (const envKey of DISCORD_CHANNEL_ENVS) {
      const channelId = process.env[envKey];
      if (!channelId) continue;
      try {
        const count = await deleteAllDiscordMessages(channelId, token);
        report.discordMessagesDeleted += count;
      } catch (e) {
        report.errors.push(`${envKey}: ${(e as Error).message}`);
      }
    }
  }
  return report;
}

async function deleteAllDiscordMessages(channelId: string, token: string): Promise<number> {
  let total = 0;
  let before: string | undefined;

  while (true) {
    const url = new URL(`https://discord.com/api/v10/channels/${channelId}/messages`);
    url.searchParams.set("limit", "100");
    if (before) url.searchParams.set("before", before);

    const res = await fetch(url, { headers: { Authorization: `Bot ${token}` } });
    if (!res.ok) break;
    const msgs = (await res.json()) as { id: string; timestamp: string }[];
    if (msgs.length === 0) break;

    const twoWeeksAgo = Date.now() - 14 * 86400_000;
    const recent = msgs.filter((m) => new Date(m.timestamp).getTime() > twoWeeksAgo);
    const old = msgs.filter((m) => new Date(m.timestamp).getTime() <= twoWeeksAgo);

    if (recent.length >= 2) {
      const bulkRes = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/bulk-delete`, {
        method: "POST",
        headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages: recent.map((m) => m.id) }),
      });
      if (bulkRes.ok) total += recent.length;
    } else if (recent.length === 1) {
      const r = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${recent[0].id}`, {
        method: "DELETE",
        headers: { Authorization: `Bot ${token}` },
      });
      if (r.ok) total += 1;
    }

    for (const m of old) {
      const r = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${m.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bot ${token}` },
      });
      if (r.ok) total += 1;
      else if (r.status === 429) {
        const ra = (await r.json()) as { retry_after?: number };
        await new Promise((res) => setTimeout(res, (ra.retry_after ?? 1) * 1000 + 100));
      }
      await new Promise((res) => setTimeout(res, 200));
    }

    if (msgs.length < 100) break;
    before = msgs[msgs.length - 1].id;
  }
  return total;
}

const TRIGGER_PHRASES = [
  "formatação geral",
  "formatacao geral",
  "formata geral",
  "formatar geral",
  "reset total",
  "reset geral",
];

export function isResetTrigger(text: string): boolean {
  const t = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return TRIGGER_PHRASES.some((p) => {
    const np = p.normalize("NFD").replace(/[̀-ͯ]/g, "");
    return t.includes(np);
  });
}
