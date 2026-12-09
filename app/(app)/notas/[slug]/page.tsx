import { GlassCard } from "@/components/glass/glass-card";
import { getDb } from "@/lib/db/client";
import { notes } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import Link from "next/link";

export const dynamic = "force-dynamic";

function renderBodyWithLinks(body: string) {
  const parts = body.split(/(\[\[[^\]]+\]\])/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[\[([^\]]+)\]\]$/);
    if (m) {
      const slug = m[1].toLowerCase().replace(/\s+/g, "-");
      return (
        <Link key={i} href={`/notas/${slug}`} className="text-primary underline-offset-2 hover:underline">
          {m[1]}
        </Link>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export default async function NotaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = getDb();
  if (!db) notFound();

  const [note] = await db.select().from(notes).where(eq(notes.slug, slug));
  if (!note) notFound();

  // Backlinks: notas cujo body contém [[<slug>|<title>]]
  const backlinks = await db
    .select()
    .from(notes)
    .where(sql`${notes.body} ILIKE ${"%[[" + slug + "]]%"} OR ${notes.body} ILIKE ${"%[[" + (note.title ?? "") + "]]%"}`);

  return (
    <article className="space-y-6">
      <header className="space-y-2">
        <Link href="/notas" className="text-sm text-muted-foreground hover:text-foreground">
          ← Notas
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">{note.title || "(sem título)"}</h1>
        {note.tags && note.tags.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {note.tags.map((t) => `#${t}`).join(" ")}
          </p>
        )}
      </header>

      <GlassCard padding="lg">
        <div className="whitespace-pre-wrap font-sans text-base leading-relaxed">
          {renderBodyWithLinks(note.body)}
        </div>
      </GlassCard>

      {backlinks.filter((b) => b.id !== note.id).length > 0 && (
        <GlassCard padding="lg" variant="subtle">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Backlinks
          </h2>
          <ul className="mt-3 space-y-1 text-sm">
            {backlinks
              .filter((b) => b.id !== note.id)
              .map((b) => (
                <li key={b.id}>
                  <Link href={`/notas/${b.slug}`} className="hover:underline">
                    {b.title || b.slug}
                  </Link>
                </li>
              ))}
          </ul>
        </GlassCard>
      )}
    </article>
  );
}
