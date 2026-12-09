/**
 * Indicadores genéricos pros cartões — texto descritivo simples,
 * sem reproduzir logos/wordmarks proprietários dos bancos ou redes.
 */

export function NetworkBadge({ network, color = "#FFFFFF", small = false }: {
  network: "MASTERCARD" | "VISA" | "ELO" | "AMEX" | "—";
  color?: string;
  small?: boolean;
}) {
  if (network === "—") return null;
  return (
    <span
      className={`font-mono font-bold tracking-[0.15em] ${small ? "text-[8px]" : "text-[10px]"}`}
      style={{ color, opacity: 0.85 }}
    >
      {network}
    </span>
  );
}

export function ChipIcon({ size = 44, variant = "gold" }: { size?: number; variant?: "gold" | "silver" }) {
  const id = `chip-${variant}-${Math.floor(size)}`;
  const colors = variant === "gold"
    ? { c1: "#F4D78A", c2: "#D4A85C", c3: "#9B7A2E" }
    : { c1: "#E5E5E9", c2: "#B8B8BD", c3: "#7E7E84" };
  return (
    <svg
      viewBox="0 0 100 80"
      width={size}
      height={size * 0.8}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={colors.c1} />
          <stop offset="50%" stopColor={colors.c2} />
          <stop offset="100%" stopColor={colors.c3} />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="100" height="80" rx="12" ry="12" fill={`url(#${id})`} />
      <g stroke="#000" strokeOpacity="0.22" fill="none" strokeWidth="1.5">
        <path d="M 18 0 V 22 H 82 V 0" />
        <path d="M 18 80 V 58 H 82 V 80" />
        <path d="M 0 35 H 18" />
        <path d="M 0 45 H 18" />
        <path d="M 82 35 H 100" />
        <path d="M 82 45 H 100" />
      </g>
      <rect x="32" y="28" width="36" height="24" rx="2" fill="#000" fillOpacity="0.07" />
    </svg>
  );
}

/**
 * Wordmark genérico do banco — apenas texto descritivo identificando
 * qual cartão é, com a cor da bandeira. NÃO tenta reproduzir o logo
 * estilizado oficial.
 */
export function BankWordmark({
  label,
  color = "#FFFFFF",
  size = "md",
}: {
  label: string;
  color?: string;
  size?: "sm" | "md";
}) {
  const cls = size === "md"
    ? "font-bold tracking-tight text-base"
    : "font-bold tracking-tight text-[10px]";
  return (
    <span className={cls} style={{ color }}>
      {label}
    </span>
  );
}
