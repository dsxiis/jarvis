"use client";

import { Eye, EyeOff } from "lucide-react";
import { usePrivacy } from "@/lib/hooks/use-privacy";
import { cn } from "@/lib/utils";

export function PrivacyToggle({ className }: { className?: string }) {
  const { isPrivate, toggle } = usePrivacy();
  return (
    <button
      onClick={toggle}
      title={isPrivate ? "Mostrar valores" : "Ocultar valores"}
      className={cn(
        "grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground",
        className,
      )}
      type="button"
    >
      {isPrivate ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
    </button>
  );
}
