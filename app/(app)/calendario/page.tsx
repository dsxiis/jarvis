import { GlassCard } from "@/components/glass/glass-card";
import { getDb } from "@/lib/db/client";
import { calendarEvents, calendarBlocks } from "@/lib/db/schema";
import { asc, gte } from "drizzle-orm";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function formatRange(start: Date, end: Date) {
  const fmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
  return `${day.format(start)} · ${fmt.format(start)}–${fmt.format(end)}`;
}

export default async function CalendarioPage() {
  const db = getDb();
  const now = new Date();
  const upcoming = db
    ? await db.select().from(calendarEvents).where(gte(calendarEvents.startAt, now)).orderBy(asc(calendarEvents.startAt)).limit(20)
    : [];
  const blocks = db ? await db.select().from(calendarBlocks) : [];

  return (
    <div className="animate-fade-up space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Próximos eventos</h1>
      </header>

      <GlassCard padding="lg">
        <h2 className="text-lg font-semibold">Eventos</h2>
        {upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Sem eventos. Mande &ldquo;agenda [evento] [data] às [hora]&rdquo; pra criar.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {upcoming.map((ev) => (
              <li key={ev.id} className="glass-subtle rounded-xl px-3 py-2">
                <p className="text-sm font-medium">{ev.title}</p>
                <p className="text-xs text-muted-foreground">{formatRange(ev.startAt, ev.endAt)}</p>
                {ev.location && <p className="text-xs text-muted-foreground">📍 {ev.location}</p>}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {blocks.length > 0 && (
        <GlassCard padding="lg" variant="subtle">
          <h2 className="text-lg font-semibold">Bloqueios recorrentes</h2>
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            {blocks.map((b) => (
              <li key={b.id}>
                <span className="text-foreground">{b.title}</span> · {WEEKDAYS[b.weekday]} {b.startTime}–{b.endTime}
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  );
}
