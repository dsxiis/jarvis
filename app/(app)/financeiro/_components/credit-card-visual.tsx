"use client";

import { useState, useRef } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { getCardBrand, type CardBrand } from "@/lib/card-brands";
import { AnimatedMoney, Money } from "@/components/animated-money";
import { ChipIcon, NetworkBadge, BankWordmark } from "@/components/card-icons";

interface Props {
  card: {
    id: string;
    name: string;
    brand?: string | null;
    limit: number | null;
    used: number;
    remaining: number | null;
    pct: number;
    closeDay: number | null;
    dueDay: number | null;
  };
  ownerName?: string;
  onEdit?: () => void;
  onDelete?: () => void;
}

export function CreditCardVisual({ card, ownerName = "CAIO PEREIRA", onEdit, onDelete }: Props) {
  const brand = getCardBrand(card.brand);
  const pctClass = card.pct < 50 ? "bg-emerald-400" : card.pct < 80 ? "bg-amber-400" : "bg-rose-400";

  return (
    <div className="flex flex-col gap-3">
      <CardFace brand={brand} ownerName={ownerName} card={{ name: card.name, used: card.used }} />

      <div className="flex items-center justify-between px-1">
        <p className="text-sm font-medium">{card.name}</p>
        {(onEdit || onDelete) && (
          <div className="flex gap-1">
            {onEdit && (
              <button onClick={onEdit} className="rounded p-1 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground">
                <Pencil className="size-3.5" />
              </button>
            )}
            {onDelete && (
              <button onClick={onDelete} className="rounded p-1 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500">
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2 px-1">
        {card.limit !== null && (
          <div className="space-y-1">
            <div className="h-1 overflow-hidden rounded-full bg-foreground/10">
              <div className={`h-full transition-all ${pctClass}`} style={{ width: `${card.pct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>{card.pct.toFixed(0)}% usado</span>
              <span><Money value={card.remaining ?? 0} /> disponível</span>
            </div>
          </div>
        )}
        <p className="text-[10px] text-muted-foreground">
          fecha dia {card.closeDay ?? "?"} · vence dia {card.dueDay ?? "?"}
        </p>
      </div>
    </div>
  );
}

/**
 * CardFace horizontal com:
 *  - Imagem real do cartão como background (se disponível em /cards/<id>.png)
 *  - Fallback: gradient + chip + texto descritivo
 *  - 3D tilt seguindo o mouse + shine effect
 *  - Overlay de nome do titular + fatura no rodapé
 */
export function CardFace({
  brand,
  ownerName = "CAIO PEREIRA",
  card,
  compact = false,
}: {
  brand: CardBrand;
  ownerName?: string;
  card?: { name: string; used: number };
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [pos, setPos] = useState({ x: 50, y: 50 });
  const [imageOk, setImageOk] = useState<boolean | null>(brand.imageUrl ? null : false);

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    setPos({ x: px, y: py });
    setTilt({
      x: ((py / 100) - 0.5) * -8,
      y: ((px / 100) - 0.5) * 8,
    });
  }

  function handleLeave() {
    setTilt({ x: 0, y: 0 });
    setPos({ x: 50, y: 50 });
  }

  const overlayLight = brand.overlayText !== "dark";
  const overlayColor = overlayLight ? "#FFFFFF" : "#1A1A1A";
  const overlayShadow = overlayLight
    ? "0 1px 2px rgba(0,0,0,0.6)"
    : "0 1px 2px rgba(255,255,255,0.5)";

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`group relative aspect-[1.586/1] w-full overflow-hidden rounded-2xl transition-transform duration-200 ease-out ${compact ? "" : "cursor-pointer"}`}
      style={{
        transform: compact
          ? undefined
          : `perspective(1000px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        background: brand.bg,
        color: brand.text,
        boxShadow:
          "0 14px 30px -10px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.06)",
      }}
    >
      {/* Imagem do cartão (carregada de /public/cards/<id>.png) */}
      {brand.imageUrl && imageOk !== false && (
        <img
          src={brand.imageUrl}
          alt=""
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${imageOk ? "opacity-100" : "opacity-0"}`}
          onLoad={() => setImageOk(true)}
          onError={() => setImageOk(false)}
        />
      )}

      {/* Fallback layer: chip + descritivo (só aparece se não tem imagem) */}
      {(!brand.imageUrl || imageOk === false) && !compact && (
        <div className="absolute inset-0">
          <div className="flex items-start justify-between p-5">
            <ChipIcon size={40} variant={brand.chipStyle} />
            <NetworkBadge network={brand.network} color={brand.text} />
          </div>
          {/* Bank label no centro do cartão pra não conflitar com overlay no rodapé */}
          <div className="absolute left-5 top-1/2 -translate-y-1/2">
            <BankWordmark label={brand.label} color={brand.text} size="md" />
          </div>
        </div>
      )}

      {/* Shine effect que segue o mouse */}
      {!compact && (
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
          style={{
            background: `radial-gradient(circle 200px at ${pos.x}% ${pos.y}%, rgba(255,255,255,0.18), transparent 60%)`,
            mixBlendMode: "overlay",
          }}
        />
      )}

      {/* Overlay: nome + fatura no rodapé */}
      {card && !compact && (
        <div
          className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5"
          style={{
            background: `linear-gradient(180deg, transparent 0%, rgba(0,0,0,${overlayLight ? 0.35 : 0}) 100%)`,
          }}
        >
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.18em] opacity-65" style={{ color: overlayColor, textShadow: overlayShadow }}>
              Titular
            </p>
            <p
              className="truncate text-[12px] font-semibold uppercase tracking-[0.18em]"
              style={{ color: overlayColor, textShadow: overlayShadow }}
            >
              {ownerName}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[9px] uppercase tracking-[0.18em] opacity-65" style={{ color: overlayColor, textShadow: overlayShadow }}>
              Fatura
            </p>
            <AnimatedMoney
              value={card.used}
              className="block font-mono text-[13px] font-bold"
            />
          </div>
        </div>
      )}

      {/* Compact: só nome simples no centro pra preview do modal */}
      {compact && (
        <div className="absolute inset-0 grid place-items-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: brand.text }}>
            {brand.label}
          </p>
        </div>
      )}
    </div>
  );
}
