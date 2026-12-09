/**
 * Tools que o Claude pode chamar no Jarvis.
 *
 * Cada tool tem: definição JSON Schema (pro Claude) + handler que executa.
 * Handlers retornam STRING (pra ir direto como tool_result no histórico).
 */
import { requireDb } from "@/lib/db/client";
import {
  transactions, bills, subscriptions, tasks, notes, calendarEvents, calendarBlocks, memories, accounts,
} from "@/lib/db/schema";
import { and, eq, ilike, desc, asc, gte, lte, sql, or, isNull, ne } from "drizzle-orm";
import { brl, relativeDate } from "@/lib/utils";
import { discordAudit } from "@/lib/notify";
import { addEventFromNlu, cancelEventFromNlu, editEventFromNlu, addBlockFromNlu } from "@/lib/modules/calendar";
import { postMemoryAudit } from "./memory";
import { billingCycle, invoiceSummary } from "@/lib/finance/invoice";
import { checkLimitsAndAlert } from "./alerts";

/** Trata 'YYYY-MM-DD' como início do dia em BRT (não meia-noite UTC). */
function parseDateFrom(s: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + "T00:00:00-03:00");
  return new Date(s);
}
/** Trata 'YYYY-MM-DD' como FIM do dia em BRT (23:59:59.999). */
function parseDateTo(s: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + "T23:59:59.999-03:00");
  return new Date(s);
}

// ============ TOOL DEFINITIONS (pro Claude) ============

export const TOOL_DEFINITIONS = [
  // ---------- Finanças ----------
  {
    name: "add_transaction",
    description: "Registra gasto ou receita. Se o usuário citou conta/cartão, pegue accountId via find_accounts e vincule.",
    input_schema: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Valor em reais (positivo)" },
        description: { type: "string" },
        kind: { type: "string", enum: ["income", "expense"] },
        category: { type: "string", description: "mercado, transporte, lazer, contas, saúde… (opcional)" },
        accountId: { type: "string", description: "UUID da conta/cartão (find_accounts antes)" },
        date: { type: "string", description: "YYYY-MM-DD (omitido = hoje)" },
      },
      required: ["amount", "description", "kind"],
    },
  },
  {
    name: "find_accounts",
    description: "Lista contas/cartões com SALDO ATUAL (campo balance) de cada conta. Use pra responder 'qual meu saldo'.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Texto pra match por nome" },
        kind: { type: "string", enum: ["checking", "credit_card", "cash", "savings"] },
      },
    },
  },
  {
    name: "add_account",
    description: "Cria conta ou cartão. Pra cartão (kind=credit_card), inclua creditLimit, closeDay e dueDay.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        kind: { type: "string", enum: ["checking", "credit_card", "cash", "savings"] },
        initialBalance: { type: "number", description: "Saldo inicial (pra contas correntes)" },
        creditLimit: { type: "number", description: "Limite (só cartão)" },
        closeDay: { type: "number", description: "Dia fechamento 1-31 (só cartão)" },
        dueDay: { type: "number", description: "Dia vencimento 1-31 (só cartão)" },
      },
      required: ["name", "kind"],
    },
  },
  {
    name: "update_account",
    description: "Edita nome/tipo/limite/dias de conta ou cartão. Pra mexer em SALDO use set_account_balance, não esta. kind: caixinha/cofre/guardado = savings.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        kind: { type: "string", enum: ["checking", "credit_card", "cash", "savings"], description: "savings = caixinha/cofre (sai do saldo gastável)" },
        creditLimit: { type: "number" },
        closeDay: { type: "number" },
        dueDay: { type: "number" },
      },
      required: ["id"],
    },
  },
  {
    name: "set_account_balance",
    description: "Ajusta o SALDO ATUAL da conta pro valor dado ('ajusta o saldo pra X'). Calcula o initialBalance sozinho considerando as tx existentes — NÃO use update_account pra isso.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        currentBalance: { type: "number", description: "Saldo final desejado" },
      },
      required: ["id", "currentBalance"],
    },
  },
  {
    name: "delete_account",
    description: "Arquiva conta/cartão (não deleta tx, mas remove o vínculo nas exibições).",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "get_card_invoice",
    description: "Mostra a fatura aberta de um cartão (gasto no ciclo atual, limite, % usado).",
    input_schema: {
      type: "object",
      properties: { id: { type: "string", description: "UUID do cartão (use find_accounts)" } },
      required: ["id"],
    },
  },
  {
    name: "set_card_invoice",
    description: "Ajusta a FATURA ATUAL do cartão pro valor dado ('a fatura tá em X', 'cartão com fatura de X'). Cria a transação de ajuste necessária no ciclo — use logo após criar cartão que já tem fatura.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "UUID do cartão" },
        currentInvoice: { type: "number", description: "Valor da fatura aberta" },
      },
      required: ["id", "currentInvoice"],
    },
  },
  {
    name: "set_default_account",
    description: "Define a conta padrão ('minha conta é X') — tx sem conta explícita caem nela. Também absorve tx órfãs antigas.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "transfer_between_accounts",
    description: "Move dinheiro entre contas do usuário (não é gasto/receita; saldo total não muda). Se a conta destino não existe, preencha createTargetName/createTargetKind pra criar.",
    input_schema: {
      type: "object",
      properties: {
        fromAccountId: { type: "string", description: "Origem" },
        toAccountId: { type: "string", description: "Destino (omita se não existe ainda)" },
        createTargetName: { type: "string", description: "Nome da conta nova a criar" },
        createTargetKind: { type: "string", enum: ["savings", "checking", "cash"], description: "caixinha = savings" },
        amount: { type: "number" },
        description: { type: "string" },
      },
      required: ["fromAccountId", "amount", "description"],
    },
  },
  {
    name: "find_transactions",
    description: "Busca transações por texto/tipo/data. Use antes de editar/remover e pra consultas.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Match parcial na descrição" },
        kind: { type: "string", enum: ["income", "expense"] },
        dateFrom: { type: "string", description: "YYYY-MM-DD" },
        dateTo: { type: "string", description: "YYYY-MM-DD" },
        limit: { type: "number", description: "padrão 10" },
      },
    },
  },
  {
    name: "update_transaction",
    description: "Atualiza transação pelo id (find_transactions antes). accountId vincula a conta/cartão.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        amount: { type: "number" },
        description: { type: "string" },
        category: { type: "string" },
        kind: { type: "string", enum: ["income", "expense"] },
        date: { type: "string", description: "YYYY-MM-DD" },
        accountId: { type: "string" },
      },
      required: ["id"],
    },
  },
  {
    name: "delete_transaction",
    description: "Deleta uma transação pelo ID (pegue via find_transactions primeiro).",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "get_balance",
    description: "FLUXO do período: entradas, saídas, top categorias. NÃO é o saldo da conta — pra saldo atual use find_accounts.",
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["today", "yesterday", "week", "month"], description: "Padrão: month" },
      },
    },
  },

  // ---------- Contas a pagar ----------
  {
    name: "add_bill",
    description: "Cadastra CONTA A PAGAR (valor + vencimento: luz, aluguel, boleto…). Não use add_task pra isso.",
    input_schema: {
      type: "object",
      properties: {
        description: { type: "string" },
        amount: { type: "number" },
        dueDate: { type: "string", description: "YYYY-MM-DD" },
        recurrence: { type: "string", description: "'monthly:DD' ou 'weekly:WD' (0=dom)" },
      },
      required: ["description", "amount", "dueDate"],
    },
  },
  {
    name: "find_bills",
    description: "Lista contas. Use pra responder 'o que tenho a pagar' e antes de marcar como paga.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        status: { type: "string", enum: ["open", "paid", "overdue", "cancelled"] },
      },
    },
  },
  {
    name: "pay_bill",
    description: "Marca conta como paga + cria a transação correspondente. Pegue id via find_bills.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "delete_bill",
    description: "Apaga uma conta. Pegue id via find_bills.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },

  // ---------- Assinaturas ----------
  {
    name: "add_subscription",
    description: "Cadastra assinatura recorrente mensal.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        amount: { type: "number" },
        chargeDay: { type: "number", description: "Dia do mês (1-31)" },
      },
      required: ["name", "amount", "chargeDay"],
    },
  },
  {
    name: "find_subscriptions",
    description: "Lista assinaturas.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        activeOnly: { type: "boolean", description: "Padrão true" },
      },
    },
  },
  {
    name: "cancel_subscription",
    description: "Marca assinatura como cancelada (inativa). Pegue id via find_subscriptions.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },

  // ---------- Tarefas ----------
  {
    name: "add_task",
    description: "Cria tarefa/TODO sem valor monetário. Conta a pagar → add_bill.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        dueDate: { type: "string", description: "YYYY-MM-DD opcional" },
        priority: { type: "string", enum: ["low", "med", "high"] },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["title"],
    },
  },
  {
    name: "find_tasks",
    description: "Lista tarefas. Padrão: só as abertas.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        status: { type: "string", enum: ["open", "done", "cancelled"] },
        dueToday: { type: "boolean" },
      },
    },
  },
  {
    name: "complete_task",
    description: "Marca tarefa como feita.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "update_task",
    description: "Edita tarefa (título, prazo, prioridade).",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        dueDate: { type: "string" },
        priority: { type: "string", enum: ["low", "med", "high"] },
      },
      required: ["id"],
    },
  },
  {
    name: "delete_task",
    description: "Apaga tarefa.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },

  // ---------- Calendário ----------
  {
    name: "add_event",
    description: "Cria evento no Google Calendar. Detecta conflito automaticamente.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
        time: { type: "string", description: "HH:mm 24h" },
        endTime: { type: "string", description: "HH:mm" },
        durationMin: { type: "number" },
        location: { type: "string" },
      },
      required: ["title", "date"],
    },
  },
  {
    name: "find_events",
    description: "Lista eventos do calendário.",
    input_schema: {
      type: "object",
      properties: {
        dateFrom: { type: "string" },
        dateTo: { type: "string" },
        query: { type: "string" },
      },
    },
  },
  {
    name: "update_event",
    description: "Remarca evento. Identifique por título.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        date: { type: "string" },
        time: { type: "string" },
      },
      required: ["title"],
    },
  },
  {
    name: "cancel_event",
    description: "Cancela evento. Identifique por título.",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
    },
  },
  {
    name: "add_block",
    description: "Bloqueio semanal recorrente no calendário (academia, almoço, etc.).",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        weekday: { type: "number", description: "0=dom, 6=sáb" },
        startTime: { type: "string", description: "HH:mm" },
        endTime: { type: "string", description: "HH:mm" },
      },
      required: ["title", "weekday", "startTime", "endTime"],
    },
  },

  // ---------- Notas ----------
  {
    name: "add_note",
    description: "Cria nota livre. Suporta [[link-pra-outra-nota]] e #tags no body.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["body"],
    },
  },
  {
    name: "find_notes",
    description: "Busca notas por texto/tag/título.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        tag: { type: "string" },
      },
    },
  },
  {
    name: "append_to_note",
    description: "Adiciona texto ao corpo de uma nota existente.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        text: { type: "string" },
      },
      required: ["id", "text"],
    },
  },
  {
    name: "delete_note",
    description: "Apaga nota.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },

  // ---------- Memórias de longo prazo ----------
  {
    name: "remember",
    description: "Guarda memória PERMANENTE sobre o usuário (datas especiais, pessoas, preferências fortes, metas, padrões). NÃO pra transações/tarefas comuns. Data anual → remindYearly; data única → remindOn.",
    input_schema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Fato em 1-2 frases, 3ª pessoa" },
        kind: {
          type: "string",
          enum: ["fact", "preference", "date", "goal", "relationship", "pattern", "other"],
        },
        importance: { type: "string", enum: ["low", "med", "high"] },
        remindYearly: { type: "string", description: "MM-DD (todo ano)" },
        remindOn: { type: "string", description: "YYYY-MM-DD (uma vez)" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["content", "kind", "importance"],
    },
  },
  {
    name: "recall_memories",
    description: "Busca nas memórias guardadas. As do dia + importantes já vêm no contexto — use só se faltar algo.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Busca parcial" },
        kind: { type: "string", enum: ["fact", "preference", "date", "goal", "relationship", "pattern", "other"] },
      },
    },
  },
  {
    name: "list_memories",
    description: "Lista todas as memórias guardadas. Use quando o usuário perguntar 'do que você se lembra de mim'.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["fact", "preference", "date", "goal", "relationship", "pattern", "other"] },
        importance: { type: "string", enum: ["low", "med", "high"] },
      },
    },
  },
  {
    name: "forget_memory",
    description: "Arquiva uma memória quando o usuário pedir pra esquecer. Id via recall_memories.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "update_memory",
    description: "Atualiza memória quando o fato mudou. Id via recall_memories.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        content: { type: "string" },
        importance: { type: "string", enum: ["low", "med", "high"] },
        remindYearly: { type: "string" },
      },
      required: ["id"],
    },
  },
] as const;

// ============ HANDLERS ============

type Ctx = { userId: string };

export async function executeTool(name: string, input: Record<string, unknown>, ctx: Ctx): Promise<string> {
  try {
    const result = await dispatch(name, input, ctx);
    return result;
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    return `ERRO ao executar ${name}: ${msg}`;
  }
}

async function dispatch(name: string, input: Record<string, unknown>, ctx: Ctx): Promise<string> {
  const db = requireDb();
  const { userId } = ctx;

  switch (name) {
    // ----- transactions -----
    case "add_transaction": {
      const { amount, description, kind, category, accountId, date } = input as {
        amount: number; description: string; kind: "income" | "expense"; category?: string; accountId?: string; date?: string;
      };
      const occurredAt = date ? new Date(date + "T12:00:00Z") : new Date();
      // Se Claude não passou accountId, busca a conta padrão automaticamente
      const { getDefaultAccountId } = await import("@/lib/owner");
      const finalAccountId = accountId ?? await getDefaultAccountId(userId);
      const [row] = await db.insert(transactions).values({
        userId,
        amount: String(amount),
        kind,
        description,
        category,
        accountId: finalAccountId,
        occurredAt,
        source: "msg",
      }).returning();
      const sign = kind === "income" ? "+" : "-";
      let accountSuffix = "";
      if (finalAccountId) {
        const [a] = await db.select().from(accounts).where(eq(accounts.id, finalAccountId));
        if (a) accountSuffix = ` · ${a.name}${!accountId ? " _(padrão)_" : ""}`;
      }
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `${kind === "income" ? "💰" : "💸"} ${sign}${brl(amount)} · ${description}${category ? ` _(${category})_` : ""}${accountSuffix}`);
      // Alertas em tempo real (limite diário, cartão > 80%) — só pra expenses
      if (kind === "expense") {
        checkLimitsAndAlert(userId, finalAccountId ?? null).catch((e) => console.error("alerts failed", e));
      }
      return JSON.stringify({ id: row.id, kind, amount, description, category, accountId: finalAccountId, occurredAt: row.occurredAt, usedDefault: !accountId && !!finalAccountId });
    }

    case "find_transactions": {
      const { query, kind, dateFrom, dateTo, limit = 10 } = input as Record<string, never>;
      const conds = [eq(transactions.userId, userId)];
      if (query) conds.push(ilike(transactions.description, `%${query}%`));
      if (kind) conds.push(eq(transactions.kind, kind));
      if (dateFrom) conds.push(gte(transactions.occurredAt, parseDateFrom(dateFrom as string)));
      if (dateTo) conds.push(lte(transactions.occurredAt, parseDateTo(dateTo as string)));
      const rows = await db.select().from(transactions).where(and(...conds)).orderBy(desc(transactions.occurredAt)).limit(Number(limit) || 10);
      return JSON.stringify(rows.map((r) => ({
        id: r.id, kind: r.kind, amount: Number(r.amount), description: r.description,
        category: r.category, occurredAt: r.occurredAt.toISOString().slice(0, 10),
      })));
    }

    case "update_transaction": {
      const { id, amount, description, category, kind, date, accountId } = input as Record<string, never>;
      const updates: Record<string, unknown> = {};
      if (amount !== undefined) updates.amount = String(amount);
      if (description) updates.description = description;
      if (category) updates.category = category;
      if (kind) updates.kind = kind;
      if (date) updates.occurredAt = new Date(date + "T12:00:00Z");
      if (accountId !== undefined) updates.accountId = accountId === null ? null : (accountId as string);
      if (Object.keys(updates).length === 0) {
        return JSON.stringify({ ok: false, error: "nenhum campo pra atualizar" });
      }
      await db.update(transactions).set(updates).where(and(eq(transactions.userId, userId), eq(transactions.id, id as string)));
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `✏️ tx editada: ${Object.keys(updates).join(", ")}`);
      return JSON.stringify({ ok: true, updated: Object.keys(updates) });
    }

    case "delete_transaction": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(transactions).where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
      if (!row) return JSON.stringify({ ok: false, error: "não encontrada" });
      await db.delete(transactions).where(eq(transactions.id, id));
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🗑️ removida: ${row.description} (${brl(Number(row.amount))})`);
      return JSON.stringify({ ok: true, deleted: row.description });
    }

    case "get_balance": {
      const period = (input.period as string) ?? "month";
      // Dia "civil" calculado em BRT, não UTC — gasto às 22h BRT é de hoje, não de amanhã
      const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
      const todayStart = new Date(todayStr + "T00:00:00-03:00");
      let start: Date;
      let end: Date | null = null;
      if (period === "today") start = todayStart;
      else if (period === "yesterday") { start = new Date(todayStart.getTime() - 86_400_000); end = todayStart; }
      else if (period === "week") start = new Date(todayStart.getTime() - 7 * 86_400_000);
      else start = new Date(todayStr.slice(0, 8) + "01T00:00:00-03:00");

      const conds = [eq(transactions.userId, userId), gte(transactions.occurredAt, start)];
      if (end) conds.push(lte(transactions.occurredAt, end));
      const rows = await db
        .select({
          kind: transactions.kind,
          total: sql<string>`sum(${transactions.amount})`,
          category: transactions.category,
        })
        .from(transactions)
        .where(and(...conds))
        .groupBy(transactions.kind, transactions.category);

      // Transferências e ajustes de baseline não são entrada nem saída de verdade
      const real = rows.filter((r) => r.category !== "transferência" && r.category !== "ajuste de fatura");
      const income = real.filter((r) => r.kind === "income").reduce((s, r) => s + Number(r.total ?? 0), 0);
      const expense = real.filter((r) => r.kind === "expense").reduce((s, r) => s + Number(r.total ?? 0), 0);
      const byCat = real
        .filter((r) => r.kind === "expense")
        .map((r) => ({ category: r.category ?? "sem categoria", total: Number(r.total) }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);

      return JSON.stringify({ period, income, expense, balance: income - expense, topExpenseCategories: byCat });
    }

    // ----- bills -----
    case "add_bill": {
      const { description, amount, dueDate, recurrence } = input as Record<string, never>;
      const [row] = await db.insert(bills).values({
        userId, description, amount: String(amount), dueDate: new Date(dueDate + "T12:00:00Z"), recurrence,
      }).returning();
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `📅 conta: ${description} ${brl(Number(amount))} vence ${dueDate}`);
      return JSON.stringify({ id: row.id });
    }

    case "find_bills": {
      const { query, status = "open" } = input as Record<string, never>;
      const conds = [eq(bills.userId, userId)];
      if (status) conds.push(eq(bills.status, status));
      if (query) conds.push(ilike(bills.description, `%${query}%`));
      const rows = await db.select().from(bills).where(and(...conds)).orderBy(asc(bills.dueDate));
      return JSON.stringify(rows.map((r) => ({
        id: r.id, description: r.description, amount: Number(r.amount),
        dueDate: r.dueDate.toISOString().slice(0, 10), status: r.status, recurrence: r.recurrence,
      })));
    }

    case "pay_bill": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(bills).where(and(eq(bills.userId, userId), eq(bills.id, id)));
      if (!row) return JSON.stringify({ ok: false, error: "não encontrada" });
      await db.update(bills).set({ status: "paid", paidAt: new Date() }).where(eq(bills.id, id));
      const { getDefaultAccountId } = await import("@/lib/owner");
      const payAccountId = await getDefaultAccountId(userId);
      await db.insert(transactions).values({
        userId, amount: row.amount, kind: "expense", description: row.description,
        category: "contas", accountId: payAccountId, occurredAt: new Date(), source: "manual",
      });
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `✅ paga: ${row.description} — ${brl(Number(row.amount))}`);
      return JSON.stringify({ ok: true, paid: row.description, amount: Number(row.amount) });
    }

    case "delete_bill": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(bills).where(and(eq(bills.userId, userId), eq(bills.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.delete(bills).where(eq(bills.id, id));
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🗑️ conta removida: ${row.description}`);
      return JSON.stringify({ ok: true });
    }

    // ----- subscriptions -----
    case "add_subscription": {
      const { name: subName, amount, chargeDay } = input as Record<string, never>;
      const [row] = await db.insert(subscriptions).values({
        userId, name: subName, amount: String(amount), chargeDay: Number(chargeDay),
      }).returning();
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🔁 assinatura: ${subName} ${brl(Number(amount))} dia ${chargeDay}`);
      return JSON.stringify({ id: row.id });
    }

    case "find_subscriptions": {
      const { query, activeOnly = true } = input as Record<string, never>;
      const conds = [eq(subscriptions.userId, userId)];
      if (activeOnly) conds.push(eq(subscriptions.active, true));
      if (query) conds.push(ilike(subscriptions.name, `%${query}%`));
      const rows = await db.select().from(subscriptions).where(and(...conds)).orderBy(subscriptions.chargeDay);
      return JSON.stringify(rows.map((r) => ({
        id: r.id, name: r.name, amount: Number(r.amount), chargeDay: r.chargeDay, active: r.active,
      })));
    }

    case "cancel_subscription": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(subscriptions).where(and(eq(subscriptions.userId, userId), eq(subscriptions.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.update(subscriptions).set({ active: false }).where(eq(subscriptions.id, id));
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `❌ assinatura cancelada: ${row.name}`);
      return JSON.stringify({ ok: true, cancelled: row.name });
    }

    // ----- tasks -----
    case "add_task": {
      const { title, dueDate, priority, tags } = input as Record<string, never>;
      const [row] = await db.insert(tasks).values({
        userId, title, dueDate: dueDate ? new Date(dueDate + "T12:00:00Z") : null,
        priority, tags: tags as string[] | undefined,
      }).returning();
      await discordAudit("DISCORD_CHANNEL_TAREFAS", `✅ tarefa: ${title}${dueDate ? ` (${relativeDate(new Date(dueDate))})` : ""}`);
      return JSON.stringify({ id: row.id });
    }

    case "find_tasks": {
      const { query, status = "open", dueToday } = input as Record<string, never>;
      const conds = [eq(tasks.userId, userId)];
      if (status) conds.push(eq(tasks.status, status));
      if (query) conds.push(ilike(tasks.title, `%${query}%`));
      if (dueToday) {
        const end = new Date(); end.setHours(23, 59, 59, 999);
        conds.push(or(isNull(tasks.dueDate), lte(tasks.dueDate, end))!);
      }
      const rows = await db.select().from(tasks).where(and(...conds)).orderBy(asc(tasks.dueDate));
      return JSON.stringify(rows.map((r) => ({
        id: r.id, title: r.title, status: r.status, priority: r.priority,
        dueDate: r.dueDate?.toISOString().slice(0, 10) ?? null,
      })));
    }

    case "complete_task": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.update(tasks).set({ status: "done", completedAt: new Date() }).where(eq(tasks.id, id));
      await discordAudit("DISCORD_CHANNEL_TAREFAS", `✔️ feita: ${row.title}`);
      return JSON.stringify({ ok: true, completed: row.title });
    }

    case "update_task": {
      const { id, title, dueDate, priority } = input as Record<string, never>;
      const updates: Record<string, unknown> = {};
      if (title) updates.title = title;
      if (dueDate) updates.dueDate = new Date(dueDate + "T12:00:00Z");
      if (priority) updates.priority = priority;
      await db.update(tasks).set(updates).where(and(eq(tasks.userId, userId), eq(tasks.id, id as string)));
      return JSON.stringify({ ok: true });
    }

    case "delete_task": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.delete(tasks).where(eq(tasks.id, id));
      await discordAudit("DISCORD_CHANNEL_TAREFAS", `🗑️ tarefa removida: ${row.title}`);
      return JSON.stringify({ ok: true });
    }

    // ----- calendar -----
    case "add_event": {
      return await addEventFromNlu(userId, input);
    }
    case "find_events": {
      const { dateFrom, dateTo, query } = input as Record<string, never>;
      const conds = [eq(calendarEvents.userId, userId)];
      if (dateFrom) conds.push(gte(calendarEvents.startAt, parseDateFrom(dateFrom as string)));
      if (dateTo) conds.push(lte(calendarEvents.startAt, parseDateTo(dateTo as string)));
      if (query) conds.push(ilike(calendarEvents.title, `%${query}%`));
      const rows = await db.select().from(calendarEvents).where(and(...conds)).orderBy(asc(calendarEvents.startAt)).limit(20);
      return JSON.stringify(rows.map((r) => ({
        id: r.id, title: r.title, startAt: r.startAt.toISOString(), endAt: r.endAt.toISOString(), location: r.location,
      })));
    }
    case "update_event": {
      return await editEventFromNlu(userId, input);
    }
    case "cancel_event": {
      return await cancelEventFromNlu(userId, input);
    }
    case "add_block": {
      return await addBlockFromNlu(userId, input);
    }

    // ----- notes -----
    case "add_note": {
      const { title, body, tags } = input as Record<string, never>;
      const slug = ((title ?? (body as string).split("\n")[0]) as string)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .slice(0, 60) || `nota-${Date.now()}`;
      const hashTags = Array.from((body as string).matchAll(/#([a-zA-Z0-9_-]+)/g)).map((m) => m[1]);
      const finalTags = Array.from(new Set([...(tags as string[] ?? []), ...hashTags]));
      const [row] = await db.insert(notes).values({
        userId, slug, title: title as string | undefined,
        body: body as string, tags: finalTags.length > 0 ? finalTags : null,
      }).returning();
      await discordAudit("DISCORD_CHANNEL_NOTAS", `📝 nota: ${title ?? (body as string).slice(0, 60)}`);
      return JSON.stringify({ id: row.id, slug });
    }
    case "find_notes": {
      const { query, tag } = input as Record<string, never>;
      const conds = [eq(notes.userId, userId)];
      if (query) conds.push(or(ilike(notes.title, `%${query}%`), ilike(notes.body, `%${query}%`))!);
      if (tag) conds.push(sql`${tag} = ANY(${notes.tags})`);
      const rows = await db.select().from(notes).where(and(...conds)).orderBy(desc(notes.updatedAt)).limit(15);
      return JSON.stringify(rows.map((r) => ({
        id: r.id, slug: r.slug, title: r.title, body: r.body.slice(0, 200), tags: r.tags,
      })));
    }
    case "append_to_note": {
      const { id, text } = input as { id: string; text: string };
      const [row] = await db.select().from(notes).where(and(eq(notes.userId, userId), eq(notes.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.update(notes).set({ body: row.body + "\n" + text, updatedAt: new Date() }).where(eq(notes.id, id));
      await discordAudit("DISCORD_CHANNEL_NOTAS", `✏️ nota atualizada: ${row.title ?? row.slug}`);
      return JSON.stringify({ ok: true });
    }
    case "delete_note": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(notes).where(and(eq(notes.userId, userId), eq(notes.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.delete(notes).where(eq(notes.id, id));
      await discordAudit("DISCORD_CHANNEL_NOTAS", `🗑️ nota removida: ${row.title ?? row.slug}`);
      return JSON.stringify({ ok: true });
    }

    // ----- accounts/cards -----
    case "find_accounts": {
      const { query, kind } = input as { query?: string; kind?: string };
      const conds = [eq(accounts.userId, userId), eq(accounts.archived, false)];
      if (kind) conds.push(eq(accounts.kind, kind));
      if (query) conds.push(ilike(accounts.name, `%${query}%`));
      const rows = await db.select().from(accounts).where(and(...conds));
      // Saldo atual de cada conta (não-cartão): inicial + entradas - saídas.
      const movs = await db
        .select({
          accountId: transactions.accountId,
          inflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.kind} = 'income'), 0)::text`,
          outflow: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${transactions.kind} = 'expense'), 0)::text`,
        })
        .from(transactions)
        .where(eq(transactions.userId, userId))
        .groupBy(transactions.accountId);
      const movByAcc = new Map(movs.map((m) => [m.accountId, m]));
      return JSON.stringify(rows.map((a) => {
        const m = movByAcc.get(a.id);
        const inflow = Number(m?.inflow ?? 0);
        const outflow = Number(m?.outflow ?? 0);
        const isCard = a.kind === "credit_card";
        return {
          id: a.id, name: a.name, kind: a.kind, isDefault: a.isDefault,
          creditLimit: a.creditLimit !== null ? Number(a.creditLimit) : null,
          closeDay: a.closeDay, dueDay: a.dueDay,
          initialBalance: Number(a.initialBalance),
          // cartão: "balance" = fatura usada no ciclo já vem via get_card_invoice; aqui só o saldo de caixa
          balance: isCard ? null : Number(a.initialBalance) + inflow - outflow,
        };
      }));
    }

    case "add_account": {
      const { name: accName, kind: accKind, initialBalance, creditLimit, closeDay, dueDay } = input as Record<string, never>;
      const isCard = (accKind as string) === "credit_card";
      let shouldBeDefault = false;
      if (!isCard) {
        const [existingDefault] = await db
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.userId, userId), eq(accounts.isDefault, true), eq(accounts.archived, false), ne(accounts.kind, "credit_card")))
          .limit(1);
        shouldBeDefault = !existingDefault;
      }
      const [row] = await db.insert(accounts).values({
        userId,
        name: accName as string,
        kind: accKind as string,
        initialBalance: String(initialBalance ?? 0),
        creditLimit: creditLimit !== undefined && creditLimit !== null ? String(creditLimit) : null,
        closeDay: closeDay !== undefined ? Number(closeDay) : null,
        dueDay: dueDay !== undefined ? Number(dueDay) : null,
        isDefault: shouldBeDefault,
      }).returning();
      if (shouldBeDefault) {
        await db
          .update(transactions)
          .set({ accountId: row.id })
          .where(and(eq(transactions.userId, userId), isNull(transactions.accountId)));
      }
      const label = isCard ? `💳 cartão` : `🏦 conta`;
      const defaultSuffix = shouldBeDefault ? " _(padrão)_" : "";
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `${label}: ${accName}${defaultSuffix}${creditLimit ? ` limite ${brl(Number(creditLimit))}` : ""}`);
      return JSON.stringify({ ok: true, id: row.id, name: accName, kind: accKind, becameDefault: shouldBeDefault });
    }

    case "update_account": {
      const { id, name: accName, kind: accKind, creditLimit, closeDay, dueDay } = input as Record<string, never>;
      // Guarda: modelo costuma tentar passar initialBalance aqui (hábito do histórico).
      // Erro explícito faz ele se corrigir e chamar set_account_balance.
      if ((input as Record<string, unknown>).initialBalance !== undefined) {
        return JSON.stringify({ ok: false, error: "update_account não mexe em saldo. Use set_account_balance com {id, currentBalance} — ele ajusta o saldo EXATO considerando as transações." });
      }
      const updates: Record<string, unknown> = {};
      if (accName) updates.name = accName;
      if (accKind) updates.kind = accKind;
      if (creditLimit !== undefined) updates.creditLimit = creditLimit !== null ? String(creditLimit) : null;
      if (closeDay !== undefined) updates.closeDay = closeDay !== null ? Number(closeDay) : null;
      if (dueDay !== undefined) updates.dueDay = dueDay !== null ? Number(dueDay) : null;
      if (Object.keys(updates).length === 0) {
        return JSON.stringify({ ok: false, error: "nenhum campo válido. Pra saldo use set_account_balance." });
      }
      await db.update(accounts).set(updates).where(and(eq(accounts.userId, userId), eq(accounts.id, id as string)));
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `✏️ conta/cartão editado: ${JSON.stringify(updates)}`);
      return JSON.stringify({ ok: true });
    }

    case "delete_account": {
      const { id } = input as { id: string };
      await db.update(accounts).set({ archived: true }).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
      return JSON.stringify({ ok: true });
    }

    case "set_account_balance": {
      const { id, currentBalance } = input as { id: string; currentBalance: number };
      const [acc] = await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
      if (!acc) return JSON.stringify({ ok: false, error: "conta não encontrada" });
      // Conta padrão absorve tx órfãs primeiro — senão o "Saldo" da home
      // (que soma órfãs por fora) não bate com o valor pedido.
      if (acc.isDefault) {
        await db
          .update(transactions)
          .set({ accountId: id })
          .where(and(eq(transactions.userId, userId), isNull(transactions.accountId)));
      }
      // saldo atual = initialBalance + sum(income) - sum(expense)
      // queremos saldo atual = currentBalance, então:
      // newInitial = currentBalance - sum(income) + sum(expense)
      const [{ inflow }] = await db
        .select({ inflow: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.accountId, id), eq(transactions.kind, "income")));
      const [{ outflow }] = await db
        .select({ outflow: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.accountId, id), eq(transactions.kind, "expense")));
      const newInitial = currentBalance - Number(inflow ?? 0) + Number(outflow ?? 0);
      await db.update(accounts).set({ initialBalance: String(newInitial) }).where(eq(accounts.id, id));
      await discordAudit(
        "DISCORD_CHANNEL_FINANCEIRO",
        `🎯 saldo de ${acc.name} ajustado pra ${brl(currentBalance)} (initial=${brl(newInitial)})`,
      );
      return JSON.stringify({
        ok: true,
        account: acc.name,
        currentBalance,
        newInitialBalance: newInitial,
        totalInflow: Number(inflow ?? 0),
        totalOutflow: Number(outflow ?? 0),
      });
    }

    case "set_default_account": {
      const { id } = input as { id: string };
      await db.update(accounts).set({ isDefault: false }).where(eq(accounts.userId, userId));
      await db.update(accounts).set({ isDefault: true }).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
      // Adota transações órfãs (sem accountId) — saldo dessa conta passa a refletir lançamentos antigos
      const orphans = await db
        .update(transactions)
        .set({ accountId: id })
        .where(and(eq(transactions.userId, userId), isNull(transactions.accountId)))
        .returning({ id: transactions.id });
      const [a] = await db.select().from(accounts).where(eq(accounts.id, id));
      const adoptedSuffix = orphans.length > 0 ? ` _(absorveu ${orphans.length} tx órfã${orphans.length === 1 ? "" : "s"})_` : "";
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `⭐ conta padrão: ${a?.name ?? "?"}${adoptedSuffix}`);
      return JSON.stringify({ ok: true, name: a?.name, adoptedOrphans: orphans.length });
    }

    case "transfer_between_accounts": {
      const { fromAccountId, toAccountId, createTargetName, createTargetKind, amount, description } = input as {
        fromAccountId: string; toAccountId?: string;
        createTargetName?: string; createTargetKind?: string;
        amount: number; description: string;
      };
      let destId = toAccountId;
      let destName = "";
      // Cria a conta destino se não veio id
      if (!destId) {
        if (!createTargetName) {
          return JSON.stringify({ ok: false, error: "informe toAccountId ou createTargetName" });
        }
        const [created] = await db.insert(accounts).values({
          userId,
          name: createTargetName,
          kind: createTargetKind ?? "savings",
          initialBalance: "0",
        }).returning();
        destId = created.id;
        destName = created.name;
      } else {
        const [d] = await db.select().from(accounts).where(eq(accounts.id, destId));
        destName = d?.name ?? "?";
      }
      const [fromAcc] = await db.select().from(accounts).where(eq(accounts.id, fromAccountId));
      const fromName = fromAcc?.name ?? "?";
      const now = new Date();
      // Insere as 2 transações com mesmo timestamp pra ficar atômico visualmente
      await db.insert(transactions).values([
        {
          userId, amount: String(amount), kind: "expense",
          description: `→ ${destName}: ${description}`,
          category: "transferência", accountId: fromAccountId,
          occurredAt: now, source: "msg",
        },
        {
          userId, amount: String(amount), kind: "income",
          description: `← ${fromName}: ${description}`,
          category: "transferência", accountId: destId,
          occurredAt: now, source: "msg",
        },
      ]);
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `🔄 transferência: ${brl(amount)} · ${fromName} → ${destName}`);
      return JSON.stringify({ ok: true, from: fromName, to: destName, amount, destAccountId: destId });
    }

    case "set_card_invoice": {
      const { id, currentInvoice } = input as { id: string; currentInvoice: number };
      const [card] = await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
      if (!card || card.kind !== "credit_card") return JSON.stringify({ ok: false, error: "cartão não encontrado" });
      const cycle = billingCycle(card.closeDay ?? 1);
      const [{ total }] = await db
        .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, id),
            eq(transactions.kind, "expense"),
            gte(transactions.occurredAt, cycle.start),
            lte(transactions.occurredAt, cycle.end)
          )
        );
      const used = Number(total ?? 0);
      const diff = currentInvoice - used;
      if (Math.abs(diff) < 0.005) {
        return JSON.stringify({ ok: true, invoice: used, note: "fatura já estava nesse valor" });
      }
      // Ajuste lançado como expense no cartão (negativo reduz a fatura).
      // Categoria "ajuste de fatura" fica FORA dos agregados do mês — é baseline, não gasto novo.
      await db.insert(transactions).values({
        userId,
        amount: String(diff),
        kind: "expense",
        description: diff > 0 ? "ajuste de fatura" : "ajuste de fatura (redução)",
        category: "ajuste de fatura",
        accountId: id,
        occurredAt: new Date(),
        source: "msg",
      });
      await discordAudit("DISCORD_CHANNEL_FINANCEIRO", `💳 fatura de ${card.name} ajustada pra ${brl(currentInvoice)}`);
      return JSON.stringify({ ok: true, card: card.name, invoice: currentInvoice, adjustment: diff });
    }

    case "get_card_invoice": {
      const { id } = input as { id: string };
      const [card] = await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.id, id)));
      if (!card || card.kind !== "credit_card") return JSON.stringify({ ok: false, error: "cartão não encontrado" });
      const cycle = billingCycle(card.closeDay ?? 1);
      const [{ total }] = await db
        .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, card.id),
            eq(transactions.kind, "expense"),
            gte(transactions.occurredAt, cycle.start),
            lte(transactions.occurredAt, cycle.end)
          )
        );
      const used = Number(total ?? 0);
      const limit = card.creditLimit !== null ? Number(card.creditLimit) : null;
      const summary = invoiceSummary(used, limit, cycle);
      return JSON.stringify({
        name: card.name,
        used: summary.used,
        limit,
        remaining: summary.remaining,
        pct: summary.pct,
        cycleStart: cycle.start.toISOString().slice(0, 10),
        cycleEnd: cycle.end.toISOString().slice(0, 10),
        dueDay: card.dueDay,
      });
    }

    // ----- memórias -----
    case "remember": {
      const { content, kind, importance, remindYearly, remindOn, tags } = input as Record<string, never>;
      const [row] = await db.insert(memories).values({
        userId,
        content: content as string,
        kind: kind as never,
        importance: importance as never,
        remindYearly: (remindYearly as string | undefined) ?? null,
        remindOn: remindOn ? new Date(remindOn as string) : null,
        tags: tags as string[] | undefined,
      }).returning();
      await postMemoryAudit("add", content as string);
      return JSON.stringify({ ok: true, id: row.id, content });
    }

    case "recall_memories": {
      const { query, kind } = input as Record<string, never>;
      const conds = [eq(memories.userId, userId), eq(memories.archived, false)];
      if (query) conds.push(ilike(memories.content, `%${query}%`));
      if (kind) conds.push(eq(memories.kind, kind));
      const rows = await db.select().from(memories).where(and(...conds)).orderBy(desc(memories.importance), desc(memories.createdAt)).limit(20);
      return JSON.stringify(rows.map((r) => ({
        id: r.id, content: r.content, kind: r.kind, importance: r.importance,
        remindYearly: r.remindYearly, remindOn: r.remindOn?.toISOString().slice(0, 10), tags: r.tags,
      })));
    }

    case "list_memories": {
      const { kind, importance } = input as Record<string, never>;
      const conds = [eq(memories.userId, userId), eq(memories.archived, false)];
      if (kind) conds.push(eq(memories.kind, kind));
      if (importance) conds.push(eq(memories.importance, importance));
      const rows = await db.select().from(memories).where(and(...conds)).orderBy(desc(memories.importance), desc(memories.createdAt));
      return JSON.stringify(rows.map((r) => ({
        id: r.id, content: r.content, kind: r.kind, importance: r.importance,
      })));
    }

    case "forget_memory": {
      const { id } = input as { id: string };
      const [row] = await db.select().from(memories).where(and(eq(memories.userId, userId), eq(memories.id, id)));
      if (!row) return JSON.stringify({ ok: false });
      await db.update(memories).set({ archived: true, updatedAt: new Date() }).where(eq(memories.id, id));
      await postMemoryAudit("del", row.content);
      return JSON.stringify({ ok: true });
    }

    case "update_memory": {
      const { id, content, importance, remindYearly } = input as Record<string, never>;
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (content) updates.content = content;
      if (importance) updates.importance = importance;
      if (remindYearly) updates.remindYearly = remindYearly;
      await db.update(memories).set(updates).where(and(eq(memories.userId, userId), eq(memories.id, id as string)));
      await postMemoryAudit("edit", `${id}: ${JSON.stringify(updates)}`);
      return JSON.stringify({ ok: true });
    }

    default:
      return JSON.stringify({ error: `ferramenta desconhecida: ${name}` });
  }
}
