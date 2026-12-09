"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { GlassCard } from "@/components/glass/glass-card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input, Label } from "@/components/ui/input";
import { CARD_BRANDS, type CardBrandId } from "@/lib/card-brands";
import { CreditCardVisual, CardFace } from "./credit-card-visual";
import { toast } from "sonner";

export interface CardSummary {
  id: string;
  name: string;
  color: string | null;
  brand?: string | null;
  limit: number | null;
  used: number;
  remaining: number | null;
  pct: number;
  closeDay: number | null;
  dueDay: number | null;
  cycleStart: string;
  cycleEnd: string;
}

interface CardFormData {
  name: string;
  brand: CardBrandId;
  creditLimit: number;
  closeDay: number;
  dueDay: number;
}

export function CardsSection({ cards, onRefresh }: { cards: CardSummary[]; onRefresh: () => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CardSummary | null>(null);

  async function deleteCard(id: string) {
    if (!confirm("Apagar esse cartão? Transações ligadas a ele ficam, mas sem vínculo.")) return;
    const res = await fetch(`/api/accounts/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Cartão apagado.");
      onRefresh();
    } else toast.error("Não consegui apagar.");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Cartões</h2>
          <p className="mt-0.5 text-[11px] uppercase tracking-widest text-muted-foreground">fatura aberta + limite</p>
        </div>
        <Button size="sm" variant="glass" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          Novo cartão
        </Button>
      </div>

      {cards.length === 0 ? (
        <GlassCard padding="lg">
          <p className="text-sm text-muted-foreground">
            nenhum cartão. clica em <strong className="text-foreground">Novo cartão</strong> ou diz no Telegram: &ldquo;cadastra cartão Nubank limite 3000 fecha dia 5 vence dia 12&rdquo;.
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <CreditCardVisual
              key={card.id}
              card={card}
              onEdit={() => setEditing(card)}
              onDelete={() => deleteCard(card.id)}
            />
          ))}
        </div>
      )}

      {(adding || editing) && (
        <CardModal
          open
          onClose={() => { setAdding(false); setEditing(null); }}
          initial={editing}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
}

function CardModal({ open, onClose, initial, onSaved }: {
  open: boolean;
  onClose: () => void;
  initial: CardSummary | null;
  onSaved: () => void;
}) {
  const [data, setData] = useState<CardFormData>({
    name: initial?.name ?? "",
    brand: (initial?.brand as CardBrandId) ?? "nubank-pf",
    creditLimit: initial?.limit ?? 0,
    closeDay: initial?.closeDay ?? 5,
    dueDay: initial?.dueDay ?? 12,
  });
  const [saving, setSaving] = useState(false);

  // Auto-fill name a partir da bandeira (só pra novo cartão)
  function pickBrand(brandId: CardBrandId) {
    const brand = CARD_BRANDS.find((b) => b.id === brandId);
    setData((d) => ({
      ...d,
      brand: brandId,
      name: !initial && (!d.name || isAutoFillable(d.name)) ? brand?.label ?? d.name : d.name,
    }));
  }

  async function save() {
    if (!data.name) {
      toast.error("Dá um nome pro cartão.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        ...(initial ? {} : { kind: "credit_card" as const, initialBalance: 0 }),
        name: data.name,
        brand: data.brand,
        creditLimit: data.creditLimit,
        closeDay: data.closeDay,
        dueDay: data.dueDay,
      };
      const url = initial ? `/api/accounts/${initial.id}` : "/api/accounts";
      const res = await fetch(url, {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        toast.success(initial ? "Cartão atualizado." : "Cartão criado.");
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
    <Modal open={open} onOpenChange={(v) => !v && onClose()} title={initial ? "Editar cartão" : "Novo cartão"} className="max-w-2xl">
      <div className="space-y-5">
        <div>
          <Label>Bandeira / Banco</Label>
          <div className="mt-2 grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1 md:grid-cols-3">
            {CARD_BRANDS.map((b) => {
              const isActive = data.brand === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => pickBrand(b.id)}
                  className={`overflow-hidden rounded-xl transition-all ${isActive ? "ring-2 ring-offset-2 ring-offset-background ring-foreground/60" : "hover:-translate-y-0.5 opacity-90 hover:opacity-100"}`}
                >
                  <CardFace brand={b} compact />
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Apelido</Label>
            <Input value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} placeholder="Nubank PJ, Itaú Black…" className="mt-1.5" />
          </div>
          <div>
            <Label>Limite (R$)</Label>
            <Input type="number" value={data.creditLimit} onChange={(e) => setData({ ...data, creditLimit: Number(e.target.value) })} className="mt-1.5" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Dia de fechamento</Label>
            <Input type="number" min={1} max={31} value={data.closeDay} onChange={(e) => setData({ ...data, closeDay: Number(e.target.value) })} className="mt-1.5" />
          </div>
          <div>
            <Label>Dia de vencimento</Label>
            <Input type="number" min={1} max={31} value={data.dueDay} onChange={(e) => setData({ ...data, dueDay: Number(e.target.value) })} className="mt-1.5" />
          </div>
        </div>

        <Button onClick={save} disabled={saving} className="w-full" size="lg">
          {saving ? "Salvando…" : initial ? "Salvar mudanças" : "Criar cartão"}
        </Button>
      </div>
    </Modal>
  );
}

/** Heurística: considera "auto-fillable" se o nome bate com algum label de bandeira. */
function isAutoFillable(name: string): boolean {
  return CARD_BRANDS.some((b) => b.label.toLowerCase() === name.toLowerCase());
}
