/**
 * Sistema de alertas em tempo real disparados após registrar uma transação:
 *  - Limite diário ultrapassado / próximo (80%, 100%)
 *  - Fatura do cartão > 80% do limite
 *
 * Enviado direto pro Telegram independente de botConfirmations
 * (porque é um alerta crítico, não confirmação da ação).
 */
import { requireDb } from "@/lib/db/client";
import { transactions, accounts } from "@/lib/db/schema";
import { getCachedPreferences } from "@/lib/preferences";
import { sendMessage } from "@/lib/notify";
import { brl } from "@/lib/utils";
import { billingCycle, invoiceSummary } from "@/lib/finance/invoice";
import { and, eq, gte, lte, sql } from "drizzle-orm";

/** Estado em memória pra não bombardear o usuário com o mesmo alerta */
const lastAlerts = new Map<string, number>();
const ALERT_COOLDOWN_MS = 4 * 3600_000; // 4 horas

function shouldSendAlert(key: string): boolean {
  const last = lastAlerts.get(key) ?? 0;
  const now = Date.now();
  if (now - last < ALERT_COOLDOWN_MS) return false;
  lastAlerts.set(key, now);
  return true;
}

async function sendAlert(text: string) {
  const telegramId = process.env.OWNER_TELEGRAM_ID;
  if (telegramId) {
    try { await sendMessage({ channel: "telegram", to: telegramId, text }); } catch {}
  }
  const whatsappId = process.env.OWNER_WHATSAPP_JID;
  if (whatsappId) {
    try { await sendMessage({ channel: "whatsapp", to: whatsappId, text }); } catch {}
  }
}

/**
 * Roda depois de cada expense registrado. Checa limites e dispara alertas.
 */
export async function checkLimitsAndAlert(userId: string, lastTxAccountId: string | null): Promise<void> {
  const prefs = await getCachedPreferences(userId);
  const db = requireDb();

  // ============ LIMITE DIÁRIO ============
  if (prefs.dailyLimit && prefs.dailyLimit > 0) {
    // Dia civil em BRT (server roda em UTC — meia-noite UTC = 21h do dia anterior em SP)
    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const todayStart = new Date(todayStr + "T00:00:00-03:00");
    const [today] = await db
      .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
      .from(transactions)
      .where(and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, todayStart),
      ));
    const todayExpense = Number(today?.total ?? 0);
    const pct = (todayExpense / prefs.dailyLimit) * 100;

    if (pct >= 100 && shouldSendAlert(`daily:${todayStart.toISOString()}:over`)) {
      await sendAlert(`🚨 *limite diário ultrapassado*\nhoje saíram ${brl(todayExpense)} (meta ${brl(prefs.dailyLimit)})\nrelaxa nos próximos dias 😅`);
    } else if (pct >= 80 && pct < 100 && shouldSendAlert(`daily:${todayStart.toISOString()}:near`)) {
      await sendAlert(`⚠️ *perto do limite diário*\nhoje: ${brl(todayExpense)} de ${brl(prefs.dailyLimit)} (${pct.toFixed(0)}%)`);
    }
  }

  // ============ LIMITE DO CARTÃO ============
  if (prefs.cardLimitAlert && lastTxAccountId) {
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, lastTxAccountId));
    if (acc && acc.kind === "credit_card" && acc.creditLimit) {
      const limit = Number(acc.creditLimit);
      const closeDay = acc.closeDay ?? 1;
      const cycle = billingCycle(closeDay);
      const [{ total }] = await db
        .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, lastTxAccountId),
          eq(transactions.kind, "expense"),
          gte(transactions.occurredAt, cycle.start),
          lte(transactions.occurredAt, cycle.end),
        ));
      const used = Number(total ?? 0);
      const summary = invoiceSummary(used, limit, cycle);

      if (summary.pct >= 100 && shouldSendAlert(`card:${lastTxAccountId}:over`)) {
        await sendAlert(`🚨 *cartão ${acc.name} bateu o limite*\nfatura: ${brl(used)} de ${brl(limit)}`);
      } else if (summary.pct >= 80 && summary.pct < 100 && shouldSendAlert(`card:${lastTxAccountId}:near`)) {
        await sendAlert(`⚠️ *cartão ${acc.name} em ${summary.pct.toFixed(0)}%*\nfatura: ${brl(used)} de ${brl(limit)}`);
      }
    }
  }
}
