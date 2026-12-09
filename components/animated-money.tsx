"use client";

import { brl } from "@/lib/utils";
import { useAnimatedNumber } from "@/lib/hooks/use-animated-number";
import { usePrivacy } from "@/lib/hooks/use-privacy";

/** Valor monetário animado, respeita o modo privacidade. */
export function AnimatedMoney({
  value,
  className,
  prefix,
  duration,
}: {
  value: number;
  className?: string;
  prefix?: string;
  duration?: number;
}) {
  const { isPrivate } = usePrivacy();
  const display = useAnimatedNumber(value, duration);
  return (
    <span className={className}>
      {prefix}{isPrivate ? "R$ •••" : brl(display)}
    </span>
  );
}

/** Valor monetário sem animação, mas com modo privacidade. */
export function Money({
  value,
  className,
  prefix,
}: {
  value: number;
  className?: string;
  prefix?: string;
}) {
  const { isPrivate } = usePrivacy();
  return (
    <span className={className}>
      {prefix}{isPrivate ? "R$ •••" : brl(value)}
    </span>
  );
}
