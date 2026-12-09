import {
  pgTable,
  uuid,
  text,
  timestamp,
  numeric,
  integer,
  boolean,
  jsonb,
  pgEnum,
  index,
  unique,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============ Enums ============
export const txKind = pgEnum("tx_kind", ["income", "expense", "transfer"]);
export const txSource = pgEnum("tx_source", ["msg", "ofx", "manual", "bank"]);
export const taskStatus = pgEnum("task_status", ["open", "done", "cancelled"]);
export const taskPriority = pgEnum("task_priority", ["low", "med", "high"]);
export const billStatus = pgEnum("bill_status", ["open", "paid", "overdue", "cancelled"]);
export const channelType = pgEnum("channel_type", ["telegram", "discord", "whatsapp", "web", "cron"]);

// ============ Users ============
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  /** Preferências do usuário (ex: morningReport, notificações futuras, etc.) */
  preferences: jsonb("preferences").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============ Finanças ============
export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // "Nubank", "Itaú", "Carteira"
  kind: text("kind").notNull().default("checking"), // checking, credit_card, cash, savings
  initialBalance: numeric("initial_balance", { precision: 14, scale: 2 }).notNull().default("0"),
  currency: text("currency").notNull().default("BRL"),
  // Específicos de cartão de crédito (só usados quando kind = "credit_card")
  creditLimit: numeric("credit_limit", { precision: 14, scale: 2 }),
  closeDay: integer("close_day"), // dia do mês que fecha a fatura (1-31)
  dueDay: integer("due_day"),     // dia do mês de vencimento (1-31)
  color: text("color"),           // cor hex/hsl pra UI (ex: "#7c3aed")
  brand: text("brand"),           // id da bandeira/banco visual (nubank, itau-pj, etc.)
  isDefault: boolean("is_default").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: txKind("kind").notNull().default("expense"),
    icon: text("icon"),
    color: text("color"),
  },
  (t) => ({
    uniqUserName: unique().on(t.userId, t.name),
  })
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "set null" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    kind: txKind("kind").notNull(),
    description: text("description").notNull(),
    category: text("category"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    source: txSource("source").notNull().default("msg"),
    sourceRef: text("source_ref"), // ex: OFX file name or message id
    rawInput: text("raw_input"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    occurredIdx: index("transactions_occurred_idx").on(t.userId, t.occurredAt),
  })
);

export const bills = pgTable("bills", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  dueDate: timestamp("due_date", { withTimezone: true, mode: "date" }).notNull(),
  status: billStatus("status").notNull().default("open"),
  recurrence: text("recurrence"), // "monthly:10" = todo dia 10
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  chargeDay: integer("charge_day").notNull(), // 1-31
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============ Tarefas ============
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    notes: text("notes"),
    status: taskStatus("status").notNull().default("open"),
    priority: taskPriority("priority"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    tags: text("tags").array(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    statusIdx: index("tasks_status_idx").on(t.userId, t.status),
  })
);

// ============ Calendar ============
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    googleEventId: text("google_event_id").notNull(),
    calendarId: text("calendar_id").notNull().default("primary"),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(false),
    status: text("status").notNull().default("confirmed"), // confirmed, cancelled
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniqGoogle: unique().on(t.userId, t.googleEventId),
    startIdx: index("calendar_start_idx").on(t.userId, t.startAt),
  })
);

export const calendarBlocks = pgTable("calendar_blocks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  weekday: integer("weekday").notNull(), // 0=dom, 6=sáb
  startTime: text("start_time").notNull(), // "08:00"
  endTime: text("end_time").notNull(), // "10:00"
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const calendarWatches = pgTable("calendar_watches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  calendarId: text("calendar_id").notNull().default("primary"),
  channelId: text("channel_id").notNull(),
  resourceId: text("resource_id").notNull(),
  expiration: timestamp("expiration", { withTimezone: true }).notNull(),
  syncToken: text("sync_token"),
});

// ============ Notas ============
export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title"),
    body: text("body").notNull().default(""),
    tags: text("tags").array(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniqSlug: unique().on(t.userId, t.slug),
  })
);

// ============ Mensageria / NLU log ============
export const messagesLog = pgTable(
  "messages_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    channel: channelType("channel").notNull(),
    fromIdentifier: text("from_identifier").notNull(),
    text: text("text").notNull(),
    /** Resposta do agente — preenchida depois de processar */
    reply: text("reply"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    raw: jsonb("raw"),
  },
  (t) => ({
    channelRecentIdx: index("messages_channel_recent_idx").on(t.userId, t.channel, t.receivedAt),
  })
);

export const nluDecisions = pgTable("nlu_decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id").references(() => messagesLog.id, { onDelete: "cascade" }),
  intent: text("intent").notNull(),
  entities: jsonb("entities").notNull().default(sql`'{}'::jsonb`),
  confidence: numeric("confidence", { precision: 4, scale: 3 }),
  actionTaken: text("action_taken"),
  resultRef: text("result_ref"), // id of resulting transaction/task/etc
  errored: boolean("errored").notNull().default(false),
  errorMsg: text("error_msg"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============ Memórias (long-term IA) ============
export const memoryKind = pgEnum("memory_kind", [
  "fact", // fato genérico ("é vegetariano")
  "preference", // gosto/desgosto ("não curte filmes de terror")
  "date", // data especial ("aniversário 20/04")
  "goal", // meta/projeto ("quer economizar pra viagem em dezembro")
  "relationship", // pessoa importante ("Ana é namorada")
  "pattern", // hábito recorrente ("vai no mercado sábado")
  "other",
]);
export const memoryImportance = pgEnum("memory_importance", ["low", "med", "high"]);

export const memories = pgTable(
  "memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    kind: memoryKind("kind").notNull().default("fact"),
    importance: memoryImportance("importance").notNull().default("med"),
    /** Para datas anuais (ex: aniversário): "MM-DD". Null se não for recorrente anual. */
    remindYearly: text("remind_yearly"),
    /** Para data específica única (ex: "passa em 2026-12-20"). Null se permanente. */
    remindOn: timestamp("remind_on", { withTimezone: true, mode: "date" }),
    tags: text("tags").array(),
    sourceMessageId: uuid("source_message_id"),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    importanceIdx: index("memories_importance_idx").on(t.userId, t.importance, t.archived),
    yearlyIdx: index("memories_yearly_idx").on(t.userId, t.remindYearly),
  })
);

// ============ OAuth tokens (Google) ============
export const oauthTokens = pgTable("oauth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "google"
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: unique().on(t.userId, t.provider),
}));
