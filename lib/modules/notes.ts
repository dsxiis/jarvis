import { requireDb } from "@/lib/db/client";
import { notes } from "@/lib/db/schema";
import { discordAudit } from "@/lib/notify";
import { and, eq, ilike, or, desc } from "drizzle-orm";
import { z } from "zod";

const NoteEntities = z.object({
  title: z.string().optional(),
  body: z.string().min(1),
  tags: z.array(z.string()).optional(),
});

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
}

export async function addNoteFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = NoteEntities.parse(entities);
  const title = e.title ?? e.body.split("\n")[0].slice(0, 60);
  const baseSlug = slugify(title);
  const db = requireDb();

  // Garante slug único
  let slug = baseSlug || `nota-${Date.now()}`;
  let i = 2;
  while (true) {
    const exists = await db.select().from(notes).where(and(eq(notes.userId, userId), eq(notes.slug, slug))).limit(1);
    if (exists.length === 0) break;
    slug = `${baseSlug}-${i++}`;
  }

  // Extrai tags de #hashtag no body também
  const hashTags = Array.from(e.body.matchAll(/#([a-zA-Z0-9_-]+)/g)).map((m) => m[1]);
  const tags = Array.from(new Set([...(e.tags ?? []), ...hashTags]));

  await db.insert(notes).values({
    userId,
    slug,
    title,
    body: e.body,
    tags: tags.length > 0 ? tags : null,
  });
  await discordAudit("DISCORD_CHANNEL_NOTAS", `📝 nota: *${title}*${tags.length > 0 ? ` — ${tags.map((t) => `#${t}`).join(" ")}` : ""}`);
  return `nota salva: ${title}`;
}

const QueryEntities = z.object({ query: z.string().min(1) });

export async function deleteNoteFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = QueryEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(notes)
    .where(and(eq(notes.userId, userId), or(ilike(notes.title, `%${e.query}%`), ilike(notes.body, `%${e.query}%`))))
    .orderBy(desc(notes.updatedAt))
    .limit(1);
  if (found.length === 0) return `não achei nota com "${e.query}".`;
  const n = found[0];
  await db.delete(notes).where(eq(notes.id, n.id));
  await discordAudit("DISCORD_CHANNEL_NOTAS", `🗑️ nota removida: ${n.title ?? n.slug}`);
  return `nota removida: ${n.title ?? n.slug}`;
}

const EditNoteEntities = z.object({
  query: z.string().min(1),
  append: z.string().min(1),
});

export async function editNoteFromNlu(userId: string, entities: Record<string, unknown>): Promise<string> {
  const e = EditNoteEntities.parse(entities);
  const db = requireDb();
  const found = await db
    .select()
    .from(notes)
    .where(and(eq(notes.userId, userId), or(ilike(notes.title, `%${e.query}%`), ilike(notes.body, `%${e.query}%`))))
    .orderBy(desc(notes.updatedAt))
    .limit(1);
  if (found.length === 0) return `não achei nota com "${e.query}".`;
  const n = found[0];
  const newBody = (n.body || "") + "\n" + e.append;
  await db.update(notes).set({ body: newBody, updatedAt: new Date() }).where(eq(notes.id, n.id));
  await discordAudit("DISCORD_CHANNEL_NOTAS", `✏️ nota atualizada: ${n.title ?? n.slug}`);
  return `nota atualizada: ${n.title ?? n.slug}`;
}

export async function queryNotes(userId: string): Promise<string> {
  const db = requireDb();
  const all = await db.select().from(notes).where(eq(notes.userId, userId)).orderBy(desc(notes.updatedAt)).limit(10);
  if (all.length === 0) return "sem notas ainda.";
  return ["*notas recentes*", ...all.map((n) => `• ${n.title ?? n.slug}`)].join("\n");
}
