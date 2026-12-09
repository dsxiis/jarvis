import { requireDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export interface UserPreferences {
  /** Relatório matinal 6h habilitado? */
  morningReport?: boolean;
  /** Bot responde no canal quando você manda comando? Off = silencioso. */
  botConfirmations?: boolean;
  /** Posta logs nos canais de auditoria do Discord (#financeiro, #tarefas, etc.)? */
  discordAudit?: boolean;
  /** Animações suaves no site (fade, slide, hover)? Off = instantâneo. */
  animations?: boolean;
  /** Alerta quando fatura do cartão passa de 80% do limite? */
  cardLimitAlert?: boolean;
  /** Posta no Discord cada transação registrada? Off = só ações importantes. */
  transactionAudit?: boolean;
  /** Modo híbrido de categoria — pergunta quando incerto. Off = sempre infere. */
  hybridCategory?: boolean;
  /** Mostra widget de Insights no dashboard? */
  showInsights?: boolean;
  /** Limite de gasto diário em reais. null = desativado. */
  dailyLimit?: number | null;
}

const DEFAULTS: Required<Omit<UserPreferences, "dailyLimit">> & { dailyLimit: number | null } = {
  morningReport: true,
  botConfirmations: true,
  discordAudit: true,
  animations: true,
  cardLimitAlert: true,
  transactionAudit: true,
  hybridCategory: true,
  showInsights: true,
  dailyLimit: null,
};

export type ResolvedPreferences = typeof DEFAULTS;

export async function getPreferences(userId: string): Promise<ResolvedPreferences> {
  const db = requireDb();
  const [u] = await db.select({ preferences: users.preferences }).from(users).where(eq(users.id, userId));
  const stored = (u?.preferences ?? {}) as UserPreferences;
  return { ...DEFAULTS, ...stored };
}

export async function updatePreferences(
  userId: string,
  patch: Partial<UserPreferences>
): Promise<ResolvedPreferences> {
  const db = requireDb();
  const current = await getPreferences(userId);
  const next = { ...current, ...patch };
  await db.update(users).set({ preferences: next }).where(eq(users.id, userId));
  return next;
}

/** Versão server-side cacheada por request (single-user assumption) */
let cached: { prefs: ResolvedPreferences; userId: string; expires: number } | null = null;

export async function getCachedPreferences(userId: string): Promise<ResolvedPreferences> {
  const now = Date.now();
  if (cached && cached.userId === userId && cached.expires > now) {
    return cached.prefs;
  }
  const prefs = await getPreferences(userId);
  cached = { prefs, userId, expires: now + 30_000 }; // 30s TTL
  return prefs;
}

export function invalidatePreferenceCache() {
  cached = null;
}
