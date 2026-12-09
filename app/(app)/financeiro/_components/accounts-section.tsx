"use client";

import { useState } from "react";
import { Wallet, Plus, Pencil, Star } from "lucide-react";
import { GlassCard } from "@/components/glass/glass-card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input, Label, Select } from "@/components/ui/input";
import { AnimatedMoney, Money } from "@/components/animated-money";
import { toast } from "sonner";

export interface CashAccount {
  id: string;
  name: string;
  kind: string;
  balance: number;
  initial: number;
  isDefault: boolean;
}

const KIND_LABEL: Record<string, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
};

export function AccountsSection({ accounts, onRefresh }: { accounts: CashAccount[]; onRefresh: () => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CashAccount | null>(null);

  // Saldo gastável = tudo menos caixinha/cofre (savings). Savings = guardado, à parte.
  const total = accounts.filter((a) => a.kind !== "savings").reduce((s, a) => s + a.balance, 0);
  const reserved = accounts.filter((a) => a.kind === "savings").reduce((s, a) => s + a.balance, 0);

  async function setDefault(id: string) {
    const res = await fetch(`/api/accounts/${id}/default`, { method: "POST" });
    if (res.ok) {
      toast.success("Marcada como padrão. ⭐");
      onRefresh();
    } else toast.error("Não consegui marcar.");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Onde está seu dinheiro</h2>
          <p className="mt-0.5 text-[11px] uppercase tracking-widest text-muted-foreground">
            gastável · <Money value={total} />
            {reserved > 0 && <> · 🐷 <Money value={reserved} /> guardado</>}
          </p>
        </div>
        <Button size="sm" variant="glass" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Nova conta
        </Button>
      </div>

      {accounts.length === 0 ? (
        <GlassCard padding="lg">
          <p className="text-sm text-muted-foreground">
            nenhuma conta. clica em <strong className="text-foreground">Nova conta</strong> ou diz no Telegram &ldquo;cadastra Nubank saldo inicial 3000&rdquo;.
          </p>
        </GlassCard>
      ) : (
        <GlassCard padding="lg">
          <ul className="divide-y divide-border/40">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-3 first:pt-1 last:pb-1">
                <div className="flex items-center gap-3">
                  <div className={`grid size-9 place-items-center rounded-xl ${a.isDefault ? "bg-amber-500/15 text-amber-500" : "glass-subtle text-muted-foreground"}`}>
                    <Wallet className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium leading-tight">{a.name}</p>
                      {a.isDefault && <Star className="size-3 fill-amber-500 text-amber-500" />}
                    </div>
                    <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
                      {KIND_LABEL[a.kind] ?? a.kind}{a.isDefault && " · padrão"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <AnimatedMoney value={a.balance} className="mr-1 font-mono text-sm" />
                  {!a.isDefault && (
                    <button
                      onClick={() => setDefault(a.id)}
                      title="Marcar como padrão"
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-amber-500/10 hover:text-amber-500"
                    >
                      <Star className="size-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => setEditing(a)}
                    title="Editar"
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!accounts.some((a) => a.isDefault) && (
            <p className="mt-4 rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-400">
              Sem conta padrão. Clica na <Star className="inline size-3" /> da que você usa mais — registros sem destino vão direto pra ela.
            </p>
          )}
        </GlassCard>
      )}

      {(adding || editing) && (
        <AccountModal open onClose={() => { setAdding(false); setEditing(null); }} initial={editing} onSaved={onRefresh} />
      )}
    </div>
  );
}

function AccountModal({ open, onClose, initial, onSaved }: {
  open: boolean;
  onClose: () => void;
  initial: CashAccount | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState(initial?.kind ?? "checking");
  // Editando: o campo é o SALDO ATUAL desejado (mais intuitivo).
  // Criando: é o saldo inicial mesmo (não existem movimentações ainda).
  const [balanceField, setBalanceField] = useState(initial ? initial.balance : 0);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!name) return toast.error("Dá um nome.");
    setSaving(true);
    try {
      // movimentações = saldo atual - saldo inicial; pro saldo virar X,
      // o novo inicial precisa ser X - movimentações
      const movements = initial ? initial.balance - initial.initial : 0;
      const initialBalance = balanceField - movements;
      const body = initial
        ? { name, kind, initialBalance }
        : { name, kind, initialBalance };
      const url = initial ? `/api/accounts/${initial.id}` : "/api/accounts";
      const res = await fetch(url, {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        toast.success(initial ? "Atualizado." : "Conta criada.");
        onSaved();
        onClose();
      } else {
        toast.error("Erro ao salvar.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onOpenChange={(v) => !v && onClose()} title={initial ? "Editar conta" : "Nova conta"}>
      <div className="space-y-4">
        <div>
          <Label>Nome</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nubank, Carteira, etc." className="mt-1.5" />
        </div>
        <div>
          <Label>Tipo</Label>
          <Select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-1.5">
            <option value="checking">Conta corrente</option>
            <option value="savings">Poupança / caixinha (sai do gastável)</option>
            <option value="cash">Dinheiro</option>
          </Select>
        </div>
        <div>
          <Label>{initial ? "Saldo atual" : "Saldo inicial"}</Label>
          <Input type="number" step="0.01" value={balanceField} onChange={(e) => setBalanceField(Number(e.target.value))} className="mt-1.5" />
          {initial && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              É o valor que vai aparecer como saldo da conta. As movimentações já registradas continuam valendo.
            </p>
          )}
        </div>
        <Button onClick={save} disabled={saving} className="w-full" size="lg">
          {saving ? "Salvando…" : initial ? "Salvar" : "Criar"}
        </Button>
      </div>
    </Modal>
  );
}
