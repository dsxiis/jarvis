import { GlassCard } from "@/components/glass/glass-card";
import { relativeDate } from "@/lib/utils";
import { getDb } from "@/lib/db/client";
import { notes } from "@/lib/db/schema";
import { desc } from "drizzle-orm";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function NotasPage() {
  const db = getDb();
  const all = db ? await db.select().from(notes).orderBy(desc(notes.updatedAt)).limit(50) : [];

  const tagMap = new Map<string, number>();
  for (const n of all) {
    for (const tag of n.tags ?? []) tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
  }

  return (
    <div className="animate-fade-up space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Anotações</h1>
      </header>

      {tagMap.size > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...tagMap].map(([tag, count]) => (
            <span key={tag} className="glass-subtle rounded-full px-3 py-1 text-xs">
              #{tag} <span className="text-muted-foreground">· {count}</span>
            </span>
          ))}
        </div>
      )}

      <GlassCard padding="lg">
        {all.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma nota. Mande &ldquo;anota: [texto]&rdquo; pra começar.
          </p>
        ) : (
          <ul className="divide-y divide-border/40">
            {all.map((n) => (
              <li key={n.id} className="py-3">
                <Link href={`/notas/${n.slug}`} className="group">
                  <p className="font-medium group-hover:text-primary">{n.title || "(sem título)"}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {relativeDate(n.updatedAt)}
                    {n.tags && n.tags.length > 0 && ` · ${n.tags.map((t) => `#${t}`).join(" ")}`}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
