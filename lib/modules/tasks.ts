import { requireDb } from "@/lib/db/client";
import { tasks } from "@/lib/db/schema";
import { discordAudit } from "@/lib/notify";
import { and, eq, isNull, or, lte, asc, ilike } from "drizzle-orm";
import { relativeDate } from "@/lib/utils";
import { z } from "zod";

const TaskEntities = z.object({
  title: z.string().min(1),
  date: z.string().optional(),
  priority: z.enum(["low", "med", "high"]).optional(),
  tags: z.array(z.string()).optional(),
});

export async function addTaskFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = TaskEntities.parse(entities);
  const db = requireDb();
  const dueDate = e.date ? new Date(e.date + "T12:00:00Z") : null;
  await db.insert(tasks).values({
    userId,
    title: e.title,
    dueDate,
    priority: e.priority,
    tags: e.tags,
  });
  const suffix = dueDate ? ` (${relativeDate(dueDate)})` : "";
  await discordAudit("DISCORD_CHANNEL_TAREFAS", `✅ nova tarefa: ${e.title}${suffix}`);
  return `tarefa criada: ${e.title}${suffix}`;
}

const CompleteEntities = z.object({
  title: z.string().min(1), // pra fazer busca fuzzy
});

export async function completeTaskFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = CompleteEntities.parse(entities);
  const db = requireDb();
  const open = await db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.status, "open")));
  const lower = e.title.toLowerCase();
  const match = open.find((t) => t.title.toLowerCase().includes(lower));
  if (!match) return `não achei uma tarefa aberta parecida com "${e.title}".`;
  await db.update(tasks).set({ status: "done", completedAt: new Date() }).where(eq(tasks.id, match.id));
  await discordAudit("DISCORD_CHANNEL_TAREFAS", `✔️ feita: ${match.title}`);
  return `marcada como feita: ${match.title}`;
}

const QueryEntities = z.object({ query: z.string().min(1) });

export async function deleteTaskFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), ilike(tasks.title, `%${e.query}%`)))
    .limit(1);
  if (found.length === 0) return `não achei tarefa com "${e.query}".`;
  const t = found[0];
  await db.delete(tasks).where(eq(tasks.id, t.id));
  await discordAudit("DISCORD_CHANNEL_TAREFAS", `🗑️ removida: ${t.title}`);
  return `removida: ${t.title}`;
}

const EditTaskEntities = z.object({
  query: z.string().min(1),
  newTitle: z.string().optional(),
  newDueDate: z.string().optional(),
  newPriority: z.enum(["low", "med", "high"]).optional(),
});

export async function editTaskFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = EditTaskEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), ilike(tasks.title, `%${e.query}%`)))
    .limit(1);
  if (found.length === 0) return `não achei tarefa com "${e.query}".`;
  const t = found[0];
  const updates: Partial<typeof t> = {};
  if (e.newTitle) updates.title = e.newTitle;
  if (e.newDueDate) updates.dueDate = new Date(e.newDueDate + "T12:00:00Z");
  if (e.newPriority) updates.priority = e.newPriority;
  if (Object.keys(updates).length === 0) return "nada pra mudar — me fala o novo título, prazo ou prioridade.";
  await db.update(tasks).set(updates).where(eq(tasks.id, t.id));
  await discordAudit("DISCORD_CHANNEL_TAREFAS", `✏️ tarefa editada: ${t.title}`);
  return `atualizada: ${updates.title ?? t.title}`;
}

export async function queryTasksToday(userId: string): Promise<string> {
  const db = requireDb();
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const list = await db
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
  if (list.length === 0) return "nenhuma tarefa pendente.";
  return ["*tarefas*", ...list.map((t) => `• ${t.title}${t.dueDate ? ` (${relativeDate(t.dueDate)})` : ""}`)].join("\n");
}
