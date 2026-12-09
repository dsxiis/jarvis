import { requireDb } from "@/lib/db/client";
import { calendarEvents, calendarWatches } from "@/lib/db/schema";
import { getCalendarClient } from "@/lib/google/auth";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import type { calendar_v3 } from "googleapis";
import type { GaxiosResponse } from "gaxios";

/**
 * Sincroniza eventos do Google Calendar pra cache local.
 * Usa syncToken pra puxar só o que mudou desde a última sync.
 */
export async function syncCalendar(userId: string) {
  const db = requireDb();
  const cal = await getCalendarClient(userId);
  const [watch] = await db.select().from(calendarWatches).where(eq(calendarWatches.userId, userId)).limit(1);

  let syncToken = watch?.syncToken ?? undefined;
  let pageToken: string | undefined;

  while (true) {
    const args: calendar_v3.Params$Resource$Events$List = {
      calendarId: "primary",
      pageToken,
      maxResults: 250,
    };
    if (syncToken) args.syncToken = syncToken;
    else {
      const now = new Date();
      args.timeMin = new Date(now.getTime() - 30 * 86400000).toISOString();
      args.singleEvents = true;
    }

    let res: GaxiosResponse<calendar_v3.Schema$Events>;
    try {
      res = (await cal.events.list(args)) as GaxiosResponse<calendar_v3.Schema$Events>;
    } catch (e) {
      const status = (e as { code?: number }).code;
      if (status === 410) {
        // syncToken expired — full re-sync next time
        syncToken = undefined;
        continue;
      }
      throw e;
    }

    for (const ev of res.data.items ?? []) {
      if (!ev.id) continue;
      if (ev.status === "cancelled") {
        await db
          .delete(calendarEvents)
          .where(and(eq(calendarEvents.userId, userId), eq(calendarEvents.googleEventId, ev.id)));
        continue;
      }
      const start = new Date(ev.start?.dateTime ?? ev.start?.date ?? Date.now());
      const end = new Date(ev.end?.dateTime ?? ev.end?.date ?? start.getTime() + 3600_000);
      await db
        .insert(calendarEvents)
        .values({
          userId,
          googleEventId: ev.id,
          title: ev.summary ?? "(sem título)",
          description: ev.description ?? null,
          location: ev.location ?? null,
          startAt: start,
          endAt: end,
          allDay: !ev.start?.dateTime,
          status: ev.status ?? "confirmed",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [calendarEvents.userId, calendarEvents.googleEventId],
          set: {
            title: ev.summary ?? "(sem título)",
            description: ev.description ?? null,
            location: ev.location ?? null,
            startAt: start,
            endAt: end,
            allDay: !ev.start?.dateTime,
            status: ev.status ?? "confirmed",
            updatedAt: new Date(),
          },
        });
    }

    if (res.data.nextPageToken) {
      pageToken = res.data.nextPageToken;
      continue;
    }
    if (res.data.nextSyncToken && watch) {
      await db.update(calendarWatches).set({ syncToken: res.data.nextSyncToken }).where(eq(calendarWatches.id, watch.id));
    }
    break;
  }
}

/**
 * Renova ou cria o watch channel do Google Calendar.
 * Watches expiram em ~7 dias — cron renova a cada 6.
 */
export async function ensureWatch(userId: string): Promise<void> {
  const db = requireDb();
  const cal = await getCalendarClient(userId);
  const [existing] = await db.select().from(calendarWatches).where(eq(calendarWatches.userId, userId)).limit(1);
  const now = Date.now();
  const expirationMs = now + 6 * 86400000;
  const channelId = randomUUID();
  const webhookUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/api/google-calendar/webhook?u=${userId}`;

  // Para o watch antigo (se houver)
  if (existing) {
    try {
      await cal.channels.stop({ requestBody: { id: existing.channelId, resourceId: existing.resourceId } });
    } catch (e) {
      console.warn("[calendar] failed to stop old watch", e);
    }
  }

  const res = await cal.events.watch({
    calendarId: "primary",
    requestBody: {
      id: channelId,
      type: "web_hook",
      address: webhookUrl,
      token: process.env.GOOGLE_CALENDAR_WEBHOOK_TOKEN,
      expiration: String(expirationMs),
    },
  });

  const values = {
    userId,
    channelId,
    resourceId: res.data.resourceId ?? "",
    expiration: new Date(expirationMs),
    calendarId: "primary",
  };

  if (existing) {
    await db.update(calendarWatches).set(values).where(eq(calendarWatches.id, existing.id));
  } else {
    await db.insert(calendarWatches).values(values);
  }
}
