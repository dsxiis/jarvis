"use client";

import { useEffect, useRef, useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import {
  SlidersHorizontal, Sunrise, MessageSquare, Hash, Sparkles, Bell, Receipt,
  Lightbulb, Brain, AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

type Prefs = {
  morningReport: boolean;
  botConfirmations: boolean;
  discordAudit: boolean;
  animations: boolean;
  cardLimitAlert: boolean;
  transactionAudit: boolean;
  hybridCategory: boolean;
  showInsights: boolean;
  dailyLimit: number | null;
};

const DEFAULT_PREFS: Prefs = {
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

type BoolKey = "morningReport" | "botConfirmations" | "discordAudit" | "animations" | "cardLimitAlert" | "transactionAudit" | "hybridCategory" | "showInsights";

interface ToggleDef {
  key: BoolKey;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

const TOGGLES: ToggleDef[] = [
  { key: "morningReport", label: "Mensagem matinal", description: "Relatório das 6h no Telegram + WhatsApp", icon: Sunrise, color: "from-orange-400 to-amber-500" },
  { key: "botConfirmations", label: "Resposta do bot", description: "Bot responde no canal quando você manda comando", icon: MessageSquare, color: "from-sky-400 to-blue-500" },
  { key: "discordAudit", label: "Log no Discord", description: "Posta nos canais de auditoria (#tarefas, etc.)", icon: Hash, color: "from-violet-400 to-purple-500" },
  { key: "transactionAudit", label: "Log de transações", description: "Cada gasto/receita é postado em #financeiro", icon: Receipt, color: "from-emerald-400 to-green-500" },
  { key: "hybridCategory", label: "Categoria híbrida", description: "Bot pergunta categoria quando incerto", icon: Brain, color: "from-cyan-400 to-teal-500" },
  { key: "showInsights", label: "Insights", description: "Card de padrões e análises no dashboard", icon: Lightbulb, color: "from-yellow-400 to-amber-500" },
  { key: "cardLimitAlert", label: "Alerta de cartão", description: "Avisa quando fatura passa de 80% do limite", icon: Bell, color: "from-rose-400 to-pink-500" },
  { key: "animations", label: "Animações suaves", description: "Transições e fades no site", icon: Sparkles, color: "from-fuchsia-400 to-pink-500" },
];

export function ControlCenter() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/preferences", { cache: "no-store" });
        const json = await res.json();
        setPrefs({ ...DEFAULT_PREFS, ...json });
      } catch {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (prefs.animations === false) {
      document.documentElement.classList.add("no-animations");
    } else {
      document.documentElement.classList.remove("no-animations");
    }
  }, [prefs.animations, loaded]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  async function savePref(patch: Partial<Prefs>) {
    try {
      const res = await fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("falhou");
    } catch {
      toast.error("Não consegui salvar.");
    }
  }

  function setBool(key: BoolKey, value: boolean) {
    setPrefs((p) => ({ ...p, [key]: value }));
    savePref({ [key]: value });
  }

  function setDailyLimit(value: number | null) {
    setPrefs((p) => ({ ...p, dailyLimit: value }));
    savePref({ dailyLimit: value });
  }

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen((o) => !o)}
        title="Central de controle"
        aria-label="Abrir central de controle"
        className={`grid size-5 place-items-center rounded transition-colors ${open ? "text-white" : "text-white/70 hover:text-white"}`}
      >
        <SlidersHorizontal className="size-3.5" />
      </button>

      {open && (
        <div
          ref={panelRef}
          className="absolute right-3 top-8 z-50 w-[360px] origin-top-right overflow-hidden rounded-2xl border border-white/10 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-150"
          style={{
            background: "rgba(20, 22, 28, 0.88)",
            backdropFilter: "blur(28px) saturate(180%)",
            WebkitBackdropFilter: "blur(28px) saturate(180%)",
          }}
        >
          <div className="border-b border-white/8 px-4 py-3">
            <p className="text-[10px] uppercase tracking-[0.18em] text-white/50">Controle</p>
            <p className="text-sm font-semibold text-white">Preferências</p>
          </div>

          {/* Limite diário (input numérico) */}
          <div className="border-b border-white/8 px-2 py-2">
            <div className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/5">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-red-400 to-rose-500 text-white shadow-md">
                <AlertTriangle className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-white/95">Limite diário</p>
                <p className="text-[11px] text-white/55">
                  {prefs.dailyLimit
                    ? `Alerta se passar de R$ ${prefs.dailyLimit.toLocaleString("pt-BR")} no dia`
                    : "Desativado — sem alerta de gasto diário"}
                </p>
              </div>
              <Switch.Root
                checked={prefs.dailyLimit !== null}
                onCheckedChange={(v) => setDailyLimit(v ? 100 : null)}
                className="relative h-[20px] w-[34px] shrink-0 cursor-pointer rounded-full bg-white/15 outline-none transition-colors data-[state=checked]:bg-emerald-500"
              >
                <Switch.Thumb className="block size-[16px] translate-x-[2px] rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[16px]" />
              </Switch.Root>
            </div>
            {prefs.dailyLimit !== null && (
              <div className="mt-1.5 flex items-center gap-2 px-2.5 pb-1.5">
                <span className="text-[11px] text-white/55">R$</span>
                <input
                  type="number"
                  min="1"
                  step="10"
                  value={prefs.dailyLimit}
                  onChange={(e) => setDailyLimit(Math.max(1, Number(e.target.value) || 1))}
                  className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[13px] text-white outline-none focus:border-white/30"
                />
                <span className="text-[11px] text-white/55">/dia</span>
              </div>
            )}
          </div>

          <ul className="divide-y divide-white/5 p-1.5">
            {TOGGLES.map(({ key, label, description, icon: Icon, color }) => (
              <li key={key}>
                <label
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-white/5"
                  htmlFor={`toggle-${key}`}
                >
                  <div
                    className={`grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br ${color} text-white shadow-md`}
                  >
                    <Icon className="size-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-white/95">{label}</p>
                    <p className="truncate text-[11px] text-white/55">{description}</p>
                  </div>
                  <Switch.Root
                    id={`toggle-${key}`}
                    checked={prefs[key]}
                    onCheckedChange={(v) => setBool(key, v)}
                    className="relative h-[20px] w-[34px] shrink-0 cursor-pointer rounded-full bg-white/15 outline-none transition-colors data-[state=checked]:bg-emerald-500"
                  >
                    <Switch.Thumb className="block size-[16px] translate-x-[2px] rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[16px]" />
                  </Switch.Root>
                </label>
              </li>
            ))}
          </ul>
          <div className="border-t border-white/8 px-4 py-2.5">
            <p className="text-[10px] text-white/40">
              Mudanças aplicam na hora · salvo automaticamente
            </p>
          </div>
        </div>
      )}
    </>
  );
}
