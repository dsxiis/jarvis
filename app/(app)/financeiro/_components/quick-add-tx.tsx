"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input, Label, Select } from "@/components/ui/input";
import { toast } from "sonner";

interface AccountOpt { id: string; name: string; kind: string; }

export interface OptimisticTx {
  tempId: string;
  amount: number;
  kind: "income" | "expense";
  description: string;
  category: string | null;
  accountId: string | null;
}

export function QuickAddTransaction({
  accounts,
  defaultAccountId,
  onOptimistic,
  onSaved,
}: {
  accounts: AccountOpt[];
  defaultAccountId: string | null;
  onOptimistic?: (tx: OptimisticTx) => void;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [accountId, setAccountId] = useState<string>(defaultAccountId ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!amount || !description) return toast.error("Preenche valor e descrição.");
    setSaving(true);

    const finalAccountId = accountId || defaultAccountId;
    // Optimistic: aplica antes da resposta da API
    onOptimistic?.({
      tempId: `tmp-${Date.now()}`,
      amount: Number(amount),
      kind,
      description,
      category: category || null,
      accountId: finalAccountId,
    });

    // Fecha o modal imediatamente — UX instantâneo
    setOpen(false);
    setAmount(""); setDescription(""); setCategory("");
    setAccountId(defaultAccountId ?? "");

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(amount),
          kind,
          description,
          category: category || null,
          accountId: finalAccountId,
        }),
      });
      if (res.ok) {
        toast.success("Registrado.");
        // Refetch silencioso pra sincronizar (substitui o tempId pelo real)
        setTimeout(onSaved, 400);
      } else {
        toast.error("Erro ao salvar — desfazendo.");
        onSaved(); // reverte (o refetch sobrescreve o optimistic)
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="default" size="lg" onClick={() => setOpen(true)} className="shrink-0">
        <Plus className="size-4" /> Registrar
      </Button>

      <Modal open={open} onOpenChange={setOpen} title="Nova transação">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={kind === "expense" ? "default" : "outline"}
              onClick={() => setKind("expense")}
            >
              Saída
            </Button>
            <Button
              type="button"
              variant={kind === "income" ? "default" : "outline"}
              onClick={() => setKind("income")}
            >
              Entrada
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Valor</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1.5" placeholder="0,00" />
            </div>
            <div>
              <Label>Categoria</Label>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1.5" placeholder="mercado, transporte…" />
            </div>
          </div>

          <div>
            <Label>Descrição</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1.5" placeholder="o que foi" />
          </div>

          {accounts.length > 0 && (
            <div>
              <Label>Conta / cartão (opcional)</Label>
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="mt-1.5">
                <option value="">— nenhuma —</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.kind === "credit_card" ? "cartão" : a.kind})</option>
                ))}
              </Select>
            </div>
          )}

          <Button onClick={save} disabled={saving} className="w-full" size="lg">
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
