import { requireDb } from "@/lib/db/client";
import { transactions, bills, subscriptions, tasks } from "@/lib/db/schema";
import { and, eq, gte, lte, sql, asc, isNull, or, lt, desc } from "drizzle-orm";
import { brl, relativeDate } from "@/lib/utils";
import { getUpcomingEvents } from "@/lib/modules/calendar";
import { loadContextMemories } from "@/lib/agent/memory";
import { inferCategory } from "@/lib/categories";
import { getCachedPreferences } from "@/lib/preferences";

/**
 * Monta o relatório matinal das 6h.
 * Seções vazias são SUPRIMIDAS — nada de "saldo: R$ X" (preferência do dono).
 */
export async function buildMorningReport(userId: string): Promise<string> {
  const db = requireDb();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 86400000);
  const weekFromNow = new Date(today.getTime() + 7 * 86400000);
  const yesterday = new Date(today.getTime() - 86400000);

  const sections: string[] = [];
  const dayName = today.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  sections.push(`*Bom dia.* ${capitalizeFirst(dayName)}.`);

  // ---- Memórias relevantes pro dia (datas especiais) ----
  const mems = await loadContextMemories(userId);
  const mmdd = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const dayMems = mems.filter((m) => m.remindYearly === mmdd || (m.remindOn && isSameDay(m.remindOn, today)));
  if (dayMems.length > 0) {
    sections.push("*⭐ hoje é especial*\n" + dayMems.map((m) => `• ${m.content}`).join("\n"));
  }

  // ---- Insight do dia (top 1: comparativo com ontem ou limite) ----
  const insight = await buildTopInsightLine(userId);
  if (insight) sections.push(insight);

  // ---- Contas vencendo hoje ou atrasadas ----
  const dueBills = await db
    .select()
    .from(bills)
    .where(and(eq(bills.userId, userId), eq(bills.status, "open"), lte(bills.dueDate, tomorrow)));
  if (dueBills.length > 0) {
    sections.push(
      "*💸 contas pra pagar*\n" +
        dueBills
          .map((b) => {
            const overdue = b.dueDate < today;
            const tag = overdue ? "⚠️ ATRASADA" : "vence hoje";
            return `• ${b.description} — ${brl(Number(b.amount))} _(${tag})_`;
          })
          .join("\n")
    );
  }

  // ---- Tarefas pra hoje ----
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const todays = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.status, "open"),
        or(isNull(tasks.dueDate), lte(tasks.dueDate, endOfDay))
      )
    )
    .orderBy(asc(tasks.dueDate));
  if (todays.length > 0) {
    sections.push(
      "*✅ tarefas*\n" + todays.map((t) => `• ${t.title}${t.dueDate ? ` _(${relativeDate(t.dueDate)})_` : ""}`).join("\n")
    );
  }

  // ---- Eventos hoje + próximos da semana ----
  const events = await getUpcomingEvents(userId, 7);
  const eventsToday = events.filter((ev) => ev.startAt >= today && ev.startAt < tomorrow);
  const eventsThisWeek = events.filter((ev) => ev.startAt >= tomorrow);
  if (eventsToday.length > 0) {
    sections.push(
      "*📅 hoje*\n" + eventsToday.map((ev) => `• ${ev.startAt.toTimeString().slice(0, 5)} — ${ev.title}`).join("\n")
    );
  }
  if (eventsThisWeek.length > 0) {
    sections.push(
      "*📅 chegando*\n" +
        eventsThisWeek.slice(0, 5).map((ev) => `• ${ev.startAt.toLocaleString("pt-BR", { weekday: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" })} — ${ev.title}`).join("\n")
    );
  }

  // ---- Assinaturas cobrando essa semana ----
  const allSubs = await db.select().from(subscriptions).where(and(eq(subscriptions.userId, userId), eq(subscriptions.active, true)));
  const dayOfMonth = today.getDate();
  const subsThisWeek = allSubs.filter((s) => {
    const diff = s.chargeDay - dayOfMonth;
    return diff >= 0 && diff <= 7;
  });
  if (subsThisWeek.length > 0) {
    sections.push(
      "*🔁 assinaturas essa semana*\n" + subsThisWeek.map((s) => `• ${s.name} — ${brl(Number(s.amount))} _(dia ${s.chargeDay})_`).join("\n")
    );
  }

  // ---- Resumo de ontem ----
  const ydayRows = await db
    .select({ category: transactions.category, total: sql<string>`sum(${transactions.amount})`, kind: transactions.kind })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        gte(transactions.occurredAt, yesterday),
        lt(transactions.occurredAt, today),
      )
    )
    .groupBy(transactions.category, transactions.kind);
  const ydayExpense = ydayRows.filter((r) => r.kind === "expense");
  if (ydayExpense.length > 0) {
    const total = ydayExpense.reduce((s, r) => s + Number(r.total ?? 0), 0);
    const top = [...ydayExpense].sort((a, b) => Number(b.total) - Number(a.total))[0];
    sections.push(`*📊 ontem*\nsaiu ${brl(total)} — top: ${top.category ?? "sem categoria"}`);
  }

  return sections.join("\n\n");
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * Linha curta de insight pro relatório matinal — escolhe o mais relevante:
 * 1. Limite diário batido ontem? (alta prioridade)
 * 2. Variação significativa vs mesmo dia semana passada
 * 3. Categoria dominante hoje
 * Retorna null se nada relevante.
 */
async function buildTopInsightLine(userId: string): Promise<string | null> {
  const db = requireDb();
  const prefs = await getCachedPreferences(userId);
  const now = new Date();
  const yStart = new Date(now);
  yStart.setDate(now.getDate() - 1);
  yStart.setHours(0, 0, 0, 0);
  const yEnd = new Date(yStart);
  yEnd.setHours(23, 59, 59, 999);

  // 1) Limite diário batido ontem?
  if (prefs.dailyLimit && prefs.dailyLimit > 0) {
    const [yRow] = await db
      .select({ total: sql<string>`coalesce(sum(${transactions.amount}),0)::text` })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.kind, "expense"),
          gte(transactions.occurredAt, yStart),
          lte(transactions.occurredAt, yEnd)
        )
      );
    const yTotal = Number(yRow?.total ?? 0);
    if (yTotal >= prefs.dailyLimit) {
      const over = yTotal - prefs.dailyLimit;
      return `*💡 insight*\nontem você passou ${brl(over)} do limite diário. hoje começa zerado — vamo segurar a onda 💪`;
    }
  }

  // 2) Variação vs mesmo dia da semana passada
  const lastWeek = new Date(yStart);
  lastWeek.setDate(yStart.getDate() - 7);
  const lastWeekEnd = new Date(lastWeek);
  lastWeekEnd.setHours(23, 59, 59, 999);
  const [yRow] = await db
    .select({ total: sql<string>`coalesce(sum(${transactions.amount}),0)::text` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, yStart),
        lte(transactions.occurredAt, yEnd)
      )
    );
  const [lwRow] = await db
    .select({ total: sql<string>`coalesce(sum(${transactions.amount}),0)::text` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, lastWeek),
        lte(transactions.occurredAt, lastWeekEnd)
      )
    );
  const yTotal = Number(yRow?.total ?? 0);
  const lwTotal = Number(lwRow?.total ?? 0);
  if (lwTotal > 0 && yTotal > 0) {
    const pct = ((yTotal - lwTotal) / lwTotal) * 100;
    if (pct <= -20) {
      return `*💡 insight*\nontem gastou ${Math.abs(pct).toFixed(0)}% menos que mesma data semana passada. 🎉`;
    }
    if (pct >= 30) {
      return `*💡 insight*\nontem gastou ${pct.toFixed(0)}% mais que mesma data semana passada. fica de olho hoje.`;
    }
  }

  return null;
}

// ============ RELATÓRIO SEMANAL (segundas de manhã) ============

/**
 * Soma transações num intervalo [start, end] e devolve totais + top categorias.
 */
async function summarizePeriod(userId: string, start: Date, end: Date) {
  const db = requireDb();
  const rows = await db
    .select({
      kind: transactions.kind,
      category: transactions.category,
      total: sql<string>`sum(${transactions.amount})::text`,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.occurredAt, start), lte(transactions.occurredAt, end)))
    .groupBy(transactions.kind, transactions.category);

  const income = rows.filter((r) => r.kind === "income").reduce((s, r) => s + Number(r.total ?? 0), 0);
  const expense = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + Number(r.total ?? 0), 0);
  const byCategory = rows
    .filter((r) => r.kind === "expense" && r.category)
    .map((r) => ({ category: r.category as string, total: Number(r.total ?? 0) }))
    .sort((a, b) => b.total - a.total);

  const [biggest] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredAt, start),
        lte(transactions.occurredAt, end)
      )
    )
    .orderBy(desc(transactions.amount))
    .limit(1);

  return { income, expense, byCategory, biggest };
}

function fmtDateShort(d: Date): string {
  return d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
}

function deltaLine(current: number, previous: number, label: string): string {
  if (previous === 0) return "";
  const diff = current - previous;
  const pct = (diff / previous) * 100;
  if (Math.abs(pct) < 1) return `vs ${label}: estável`;
  if (pct < 0) return `vs ${label}: -${Math.abs(pct).toFixed(0)}% (economizou ${brl(Math.abs(diff))}) 🎉`;
  return `vs ${label}: +${pct.toFixed(0)}% (${brl(diff)} a mais)`;
}

/**
 * Resumo da semana anterior (segunda-domingo).
 * Roda segunda de manhã.
 */
export async function buildWeeklyReport(userId: string): Promise<string | null> {
  const now = new Date();
  // Domingo passado (fim da semana)
  const weekEnd = new Date(now);
  weekEnd.setDate(now.getDate() - 1);
  weekEnd.setHours(23, 59, 59, 999);
  // Segunda passada (início)
  const weekStart = new Date(weekEnd);
  weekStart.setDate(weekEnd.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);
  // Semana anterior pra comparação
  const prevWeekEnd = new Date(weekStart.getTime() - 1);
  const prevWeekStart = new Date(prevWeekEnd);
  prevWeekStart.setDate(prevWeekEnd.getDate() - 6);
  prevWeekStart.setHours(0, 0, 0, 0);

  const cur = await summarizePeriod(userId, weekStart, weekEnd);
  if (cur.expense === 0 && cur.income === 0) return null; // semana zerada → não envia
  const prev = await summarizePeriod(userId, prevWeekStart, prevWeekEnd);

  const lines: string[] = [];
  lines.push(`*📅 resumo da semana* _(${fmtDateShort(weekStart)} → ${fmtDateShort(weekEnd)})_`);
  lines.push("");
  if (cur.income > 0) lines.push(`💰 entradas: ${brl(cur.income)}`);
  lines.push(`💸 saídas: ${brl(cur.expense)}`);
  lines.push(`🔵 saldo: ${brl(cur.income - cur.expense)}`);

  if (cur.byCategory.length > 0) {
    const top3 = cur.byCategory.slice(0, 3);
    lines.push("");
    lines.push("*top categorias*");
    top3.forEach((c) => {
      const cat = inferCategory(c.category);
      const pct = ((c.total / cur.expense) * 100).toFixed(0);
      lines.push(`${cat.emoji} ${c.category} — ${brl(c.total)} _(${pct}%)_`);
    });
  }

  if (cur.biggest) {
    lines.push("");
    lines.push(`🏔️ maior gasto: ${brl(Number(cur.biggest.amount))} _(${cur.biggest.description})_`);
  }

  const delta = deltaLine(cur.expense, prev.expense, "semana passada");
  if (delta) {
    lines.push("");
    lines.push(delta);
  }

  return lines.join("\n");
}

// ============ RELATÓRIO MENSAL (dia 11 — ciclo salarial) ============

/**
 * Resumo do ciclo salarial que acabou de fechar (dia 11/M-1 → dia 10/M).
 * Roda dia 11 de cada mês.
 */
export async function buildMonthlyReport(userId: string): Promise<string | null> {
  const SALARY_DAY = 10;
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-indexed

  // Ciclo recém-fechado: dia 11 do mês passado → dia 10 do mês atual
  const cycleStart = new Date(y, m - 1, SALARY_DAY + 1, 0, 0, 0, 0);
  const cycleEnd = new Date(y, m, SALARY_DAY, 23, 59, 59, 999);

  // Ciclo anterior (pra comparação)
  const prevStart = new Date(y, m - 2, SALARY_DAY + 1, 0, 0, 0, 0);
  const prevEnd = new Date(y, m - 1, SALARY_DAY, 23, 59, 59, 999);

  const cur = await summarizePeriod(userId, cycleStart, cycleEnd);
  if (cur.expense === 0 && cur.income === 0) return null;
  const prev = await summarizePeriod(userId, prevStart, prevEnd);

  const fmt = (d: Date) =>
    d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

  const lines: string[] = [];
  lines.push(`*📊 fechamento do mês* _(${fmt(cycleStart)} → ${fmt(cycleEnd)})_`);
  lines.push("");
  if (cur.income > 0) lines.push(`💰 entradas: ${brl(cur.income)}`);
  lines.push(`💸 saídas: ${brl(cur.expense)}`);
  lines.push(`🔵 saldo do ciclo: ${brl(cur.income - cur.expense)}`);

  if (cur.byCategory.length > 0) {
    lines.push("");
    lines.push("*top categorias*");
    cur.byCategory.slice(0, 5).forEach((c) => {
      const cat = inferCategory(c.category);
      const pct = ((c.total / cur.expense) * 100).toFixed(0);
      lines.push(`${cat.emoji} ${c.category} — ${brl(c.total)} _(${pct}%)_`);
    });
  }

  if (cur.biggest) {
    lines.push("");
    lines.push(`🏔️ maior gasto: ${brl(Number(cur.biggest.amount))} _(${cur.biggest.description})_`);
  }

  const delta = deltaLine(cur.expense, prev.expense, "ciclo passado");
  if (delta) {
    lines.push("");
    lines.push(delta);
  }

  // Dica de poupança
  if (cur.income > 0 && cur.income - cur.expense > 0) {
    const saved = cur.income - cur.expense;
    const savedPct = (saved / cur.income) * 100;
    lines.push("");
    lines.push(`💪 você guardou ${savedPct.toFixed(0)}% do que entrou (${brl(saved)})`);
  }

  return lines.join("\n");
}
