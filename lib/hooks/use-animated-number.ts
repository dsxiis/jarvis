"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Anima um valor numérico de A → B com cubic ease-out.
 * Sempre começa em 0 (na montagem) e anima até o target — assim na
 * primeira renderização os números "sobem" suavemente em vez de aparecerem.
 * Quando target muda, anima a partir do display atual.
 */
export function useAnimatedNumber(target: number, duration = 900): number {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const displayRef = useRef(0);

  useEffect(() => {
    displayRef.current = display;
  }, [display]);

  useEffect(() => {
    if (Math.abs(displayRef.current - target) < 0.005) {
      setDisplay(target);
      return;
    }
    fromRef.current = displayRef.current;
    startRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3); // cubic ease-out
      const value = fromRef.current + (target - fromRef.current) * eased;
      setDisplay(value);
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, duration]);

  return display;
}
