"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { ControlCenter } from "@/components/control-center";

const SECTION_NAMES: Record<string, string> = {
  "/": "Hub",
  "/financeiro": "Carteira",
  "/tarefas": "Tarefas",
  "/calendario": "Calendário",
  "/notas": "Notas",
};

export function MenuBar() {
  const pathname = usePathname();
  const [time, setTime] = useState<string>("");

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const days = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
      const day = days[now.getDay()];
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      setTime(`${day} ${hh}:${mm}`);
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);

  const sectionName =
    SECTION_NAMES[pathname] ??
    Object.entries(SECTION_NAMES).find(([k]) => k !== "/" && pathname.startsWith(k))?.[1] ?? "";

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-7 overflow-visible">
      <div
        className="absolute inset-0 backdrop-blur-2xl"
        style={{
          background: "rgba(0,0,0,0.25)",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
        }}
      />
      <div className="relative mx-auto flex h-full max-w-[1800px] items-center justify-between px-4 text-[12px] font-medium text-white/85">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-3.5" />
            <span className="font-semibold">Jarvis</span>
          </div>
          {sectionName && <span className="text-white/70">{sectionName}</span>}
        </div>
        <div className="relative flex items-center gap-3">
          <ControlCenter />
          <span className="font-mono tabular-nums text-white/85">{time}</span>
        </div>
      </div>
    </header>
  );
}
