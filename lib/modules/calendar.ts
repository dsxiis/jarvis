import { requireDb } from "@/lib/db/client";
import { calendarEvents, calendarBlocks } from "@/lib/db/schema";
import { discordAudit } from "@/lib/notify";
import { getCalendarClient } from "@/lib/google/auth";
import { and, eq, gte, lte, asc } from "drizzle-orm";
import { z } from "zod";

const AddEventEntities = z.object({
  title: z.string().min(1),
  date: z.string(), // ISO YYYY-MM-DD
  time: z.string().optional(), // HH:mm
  endTime: z.string().optional(),
  durationMin: z.coerce.number().optional(),
  location: z.string().optional(),
});

function combine(date: string, time: string | undefined): Date {
  const t = time ?? "09:00";
  return new Date(`${date}T${t}:00-03:00`);
}

export async function addEventFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = AddEventEntities.parse(entities);
  const start = combine(e.date, e.time);
  const end = e.endTime
    ? combine(e.date, e.endTime)
    : new Date(start.getTime() + (e.durationMin ?? 60) * 60_000);

  // checar conflito
  const conflict = await detectConflict(userId, start, end);
  if (conflict) {
    return `⚠️ conflito com "${conflict}" nesse horário. Quer marcar mesmo assim? Responda "sim, marca [evento]"`;
  }

  // criar no Google
  const cal = await getCalendarClient(userId);
  const created = await cal.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: e.title,
      location: e.location,
      start: { dateTime: start.toISOString(), timeZone: "America/Sao_Paulo" },
      end: { dateTime: end.toISOString(), timeZone: "America/Sao_Paulo" },
    },
  });

  // cache local
  const db = requireDb();
  await db
    .insert(calendarEvents)
    .values({
      userId,
      googleEventId: created.data.id!,
      title: e.title,
      location: e.location,
      startAt: start,
      endAt: end,
    })
    .onConflictDoNothing();

  const human = `${start.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`;
  await discordAudit("DISCORD_CHANNEL_CALENDAR", `📅 evento: ${e.title} @ ${human}`);
  return `evento criado: ${e.title} em ${human}`;
}

async function detectConflict(userId: string, start: Date, end: Date): Promise<string | null> {
  const db = requireDb();
  const overlapping = await db
    .select()
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        lte(calendarEvents.startAt, end),
        gte(calendarEvents.endAt, start)
      )
    )
    .limit(1);
  if (overlapping.length > 0) return overlapping[0].title;

  // checar bloqueios recorrentes
  const blocks = await db.select().from(calendarBlocks).where(eq(calendarBlocks.userId, userId));
  const dow = start.getDay();
  const startHHMM = start.toTimeString().slice(0, 5);
  const endHHMM = end.toTimeString().slice(0, 5);
  for (const b of blocks) {
    if (b.weekday === dow && startHHMM < b.endTime && endHHMM > b.startTime) {
      return b.title;
    }
  }
  return null;
}

const CancelEntities = z.object({ title: z.string().min(1) });

export async function cancelEventFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = CancelEntities.parse(entities);
  const db = requireDb();
  const now = new Date();
  const future = await db
    .select()
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, now)));
  const lower = e.title.toLowerCase();
  const match = future.find((ev) => ev.title.toLowerCase().includes(lower));
  if (!match) return `não achei evento futuro chamado "${e.title}".`;
  const cal = await getCalendarClient(userId);
  await cal.events.delete({ calendarId: "primary", eventId: match.googleEventId });
  await db.delete(calendarEvents).where(eq(calendarEvents.id, match.id));
  await discordAudit("DISCORD_CHANNEL_CALENDAR", `❌ cancelado: ${match.title}`);
  return `evento cancelado: ${match.title}`;
}

const EditEntities = z.object({
  title: z.string().min(1),
  date: z.string().optional(),
  time: z.string().optional(),
});

export async function editEventFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = EditEntities.parse(entities);
  const db = requireDb();
  const now = new Date();
  const future = await db
    .select()
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, now)));
  const lower = e.title.toLowerCase();
  const match = future.find((ev) => ev.title.toLowerCase().includes(lower));
  if (!match) return `não achei evento futuro chamado "${e.title}".`;

  const dateToUse = e.date ?? match.startAt.toISOString().slice(0, 10);
  const timeToUse = e.time ?? match.startAt.toTimeString().slice(0, 5);
  const newStart = combine(dateToUse, timeToUse);
  const duration = match.endAt.getTime() - match.startAt.getTime();
  const newEnd = new Date(newStart.getTime() + duration);

  const cal = await getCalendarClient(userId);
  await cal.events.patch({
    calendarId: "primary",
    eventId: match.googleEventId,
    requestBody: {
      start: { dateTime: newStart.toISOString(), timeZone: "America/Sao_Paulo" },
      end: { dateTime: newEnd.toISOString(), timeZone: "America/Sao_Paulo" },
    },
  });
  await db.update(calendarEvents).set({ startAt: newStart, endAt: newEnd, updatedAt: new Date() }).where(eq(calendarEvents.id, match.id));
  await discordAudit("DISCORD_CHANNEL_CALENDAR", `🔁 remarcado: ${match.title} → ${newStart.toLocaleString("pt-BR")}`);
  return `remarcado: ${match.title} → ${newStart.toLocaleString("pt-BR")}`;
}

const BlockEntities = z.object({
  title: z.string().min(1),
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string(),
  endTime: z.string(),
});

export async function addBlockFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = BlockEntities.parse(entities);
  const db = requireDb();
  await db.insert(calendarBlocks).values({
    userId,
    title: e.title,
    weekday: e.weekday,
    startTime: e.startTime,
    endTime: e.endTime,
  });
  const weekdays = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  await discordAudit("DISCORD_CHANNEL_CALENDAR", `⛔ bloqueio: ${weekdays[e.weekday]} ${e.startTime}-${e.endTime} (${e.title})`);
  return `bloqueio criado: ${weekdays[e.weekday]} ${e.startTime}-${e.endTime} (${e.title})`;
}

export async function queryEventsToday(userId: string): Promise<string> {
  const db = requireDb();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const list = await db
    .select()
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, start), lte(calendarEvents.startAt, end)))
    .orderBy(asc(calendarEvents.startAt));
  if (list.length === 0) return "sem eventos hoje.";
  return ["*hoje*", ...list.map((ev) => `• ${ev.startAt.toTimeString().slice(0, 5)} — ${ev.title}`)].join("\n");
}

/** Pega eventos próximos (próximos 7 dias) — usado pelo relatório matinal. */
export async function getUpcomingEvents(userId: string, days = 7) {
  const db = requireDb();
  const start = new Date();
  const end = new Date(Date.now() + days * 86400000);
  return db
    .select()
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, start), lte(calendarEvents.startAt, end)))
    .orderBy(asc(calendarEvents.startAt));
}
