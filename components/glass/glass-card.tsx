import { cn } from "@/lib/utils";
import { forwardRef } from "react";

export type GlassVariant = "default" | "strong" | "subtle";

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  padding?: "none" | "sm" | "md" | "lg";
}

const paddingMap = {
  none: "",
  sm: "p-3",
  md: "p-5",
  lg: "p-6",
};

/**
 * "default": card SÓLIDO dentro da janela (estilo App Store)
 * "strong": glass real com blur (pra UI flutuante como dock, menu bar)
 * "subtle": card mais leve (background mais transparente)
 */
const variantMap: Record<GlassVariant, string> = {
  default: "glass",
  strong: "glass-strong",
  subtle: "glass-subtle",
};

export const GlassCard = forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, variant = "default", padding = "md", children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          variantMap[variant],
          paddingMap[padding],
          "rounded-xl",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
GlassCard.displayName = "GlassCard";
