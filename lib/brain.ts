import { requireDb } from "@/lib/db/client";
import { messagesLog, nluDecisions } from "@/lib/db/schema";
import { getOwnerId, isOwnerFromChannel } from "@/lib/owner";
import { runAgent } from "@/lib/agent/agent";
import type { IncomingMessage } from "@/lib/adapters/types";
import { sendMessage } from "@/lib/notify";
import { and, eq, gte, desc } from "drizzle-orm";
import { isResetTrigger, resetAll } from "@/lib/admin/reset";
import { getCachedPreferences } from "@/lib/preferences";

const HISTORY_WINDOW_MIN = 15; // últimos 15 min contam como mesma conversa
const HISTORY_MAX_TURNS = 4; // só os últimos 4 turnos — evita misturar contextos

/**
 * Recebe uma mensagem de qualquer canal, roda o agente Claude com histórico
 * recente do mesmo canal, devolve resposta natural.
 */
export async function processIncoming(msg: IncomingMessage): Promise<void> {
  // 1) Auth: só o dono
  if (!isOwnerFromChannel(msg.channel, msg.fromIdentifier)) {
    console.warn(`[brain] ignored msg from non-owner ${msg.channel}:${msg.fromIdentifier}`);
    return;
  }

  let userId: string;
  try {
    userId = await getOwnerId();
  } catch (e) {
    console.error("[brain] getOwnerId failed:", e);
    await sendMessage({ channel: msg.channel, to: msg.fromIdentifier, text: `cérebro travou pra te identificar: ${(e as Error).message}` });
    return;
  }

  // 1.5) Special trigger: "formatação geral" zera tudo
  if (isResetTrigger(msg.text)) {
    try {
      await sendMessage({ channel: msg.channel, to: msg.fromIdentifier, text: "🧹 Formatação geral iniciada…" });
      const report = await resetAll();
      const reply = `✅ formatado.\n• ${report.tablesCleared.length} tabelas zeradas\n• ${report.discordMessagesDeleted} msg apagadas no Discord${report.errors.length > 0 ? `\n• ${report.errors.length} erro(s)` : ""}`;
      await sendMessage({ channel: msg.channel, to: msg.fromIdentifier, text: reply });
    } catch (e) {
      await sendMessage({ channel: msg.channel, to: msg.fromIdentifier, text: `erro no reset: ${(e as Error).message}` });
    }
    return;
  }

  const db = requireDb();

  // 2) Carrega histórico recente do mesmo canal
  let history: { user: string; assistant: string | null }[] = [];
  try {
    const since = new Date(Date.now() - HISTORY_WINDOW_MIN * 60_000);
    const recent = await db
      .select({ text: messagesLog.text, reply: messagesLog.reply })
      .from(messagesLog)
      .where(
        and(
          eq(messagesLog.userId, userId),
          eq(messagesLog.channel, msg.channel),
          gte(messagesLog.receivedAt, since)
        )
      )
      .orderBy(desc(messagesLog.receivedAt))
      .limit(HISTORY_MAX_TURNS);
    // recent vem em ordem reversa (mais novo primeiro). Inverte pra cronológica.
    history = recent.reverse().map((r) => ({ user: r.text, assistant: r.reply }));
  } catch (e) {
    console.error("[brain] history load failed:", e);
  }

  // 3) Log mensagem (best-effort)
  let logRowId: string | null = null;
  try {
    const [row] = await db
      .insert(messagesLog)
      .values({
        userId,
        channel: msg.channel,
        fromIdentifier: msg.fromIdentifier,
        text: msg.text,
        receivedAt: msg.receivedAt,
        raw: JSON.parse(JSON.stringify(msg.raw ?? {})) as object,
      })
      .returning();
    logRowId = row.id;
  } catch (e) {
    console.error("[brain] messagesLog insert failed:", e);
  }

  // 4) Roda o agente com histórico
  let reply: string;
  let errored = false;
  let errorMsg: string | null = null;
  let actionTaken = "agent";
  let iterations = 0;
  let toolNames: string[] = [];

  try {
    const result = await runAgent({ userId, text: msg.text, history });
    reply = result.reply || "feito.";
    iterations = result.iterations;
    toolNames = result.toolCalls.map((t) => t.name);
    errored = result.errored;
    if (result.toolCalls.length > 0) {
      actionTaken = result.toolCalls.map((t) => t.name).join(",");
    }
  } catch (e) {
    errored = true;
    errorMsg = (e as Error).message;
    const stack = (e as Error).stack ?? "";
    console.error("[brain] agent failed:", errorMsg, "\nstack:", stack);
    reply = `cérebro deu erro: ${errorMsg}`;
  }

  // 5) Atualiza messagesLog com a resposta (pra usar como histórico futuro)
  if (logRowId) {
    try {
      await db.update(messagesLog).set({ reply }).where(eq(messagesLog.id, logRowId));
    } catch (e) {
      console.error("[brain] update reply failed:", e);
    }

    try {
      await db.insert(nluDecisions).values({
        messageId: logRowId,
        intent: toolNames[0] ?? "agent",
        entities: { iterations, toolCalls: toolNames },
        confidence: "1.000",
        actionTaken,
        errored,
        errorMsg,
      });
    } catch (e) {
      console.error("[brain] nluDecisions insert failed:", e);
    }
  }

  // 6) Responde (respeita preferência botConfirmations)
  try {
    const prefs = await getCachedPreferences(userId);
    if (prefs.botConfirmations !== false) {
      await sendMessage({ channel: msg.channel, to: msg.fromIdentifier, text: reply });
    }
  } catch (e) {
    console.error("[brain] sendMessage failed:", e);
  }
}
