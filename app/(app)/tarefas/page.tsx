import { GlassCard } from "@/components/glass/glass-card";
import { relativeDate } from "@/lib/utils";
import { getDb } from "@/lib/db/client";
import { tasks } from "@/lib/db/schema";
import { asc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function TarefasPage() {
  const db = getDb();
  const open = db
    ? await db.select().from(tasks).where(eq(tasks.status, "open")).orderBy(asc(tasks.dueDate))
    : [];
  const done = db
    ? await db.select().from(tasks).where(eq(tasks.status, "done")).orderBy(asc(tasks.completedAt)).limit(10)
    : [];

  return (
    <div className="animate-fade-up space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">O que fazer</h1>
      </header>

      <GlassCard padding="lg">
        <h2 className="text-lg font-semibold">Abertas</h2>
        {open.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Nada pendente. Mande &ldquo;lembra de [coisa]&rdquo; pra criar uma tarefa.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {open.map((t) => (
              <li key={t.id} className="glass-subtle flex items-center justify-between rounded-xl px-3 py-2 text-sm">
                <div>
                  <p>{t.title}</p>
                  {t.dueDate && (
                    <p className="text-xs text-muted-foreground">vence {relativeDate(t.dueDate)}</p>
                  )}
                </div>
                {t.priority && (
                  <span className="font-mono text-xs uppercase text-muted-foreground">{t.priority}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {done.length > 0 && (
        <GlassCard padding="lg" variant="subtle">
          <h2 className="text-lg font-semibold">Feitas recentemente</h2>
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            {done.map((t) => (
              <li key={t.id} className="flex items-center justify-between">
                <span className="line-through">{t.title}</span>
                {t.completedAt && <span className="text-xs">{relativeDate(t.completedAt)}</span>}
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  );
}
