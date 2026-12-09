"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, ArrowRight } from "lucide-react";
import { GlassCard } from "@/components/glass/glass-card";

interface MonthEvent {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  location: string | null;
}

interface CellDay {
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  events: MonthEvent[];
}

const WEEKDAY_LABELS = ["D", "S", "T", "Q", "Q", "S", "S"];

export function MonthCalendar({ events }: { events: MonthEvent[] | null }) {
  const [hoverDay, setHoverDay] = useState<CellDay | null>(null);

  const { grid, monthLabel } = useMemo(() => buildGrid(events ?? []), [events]);

  return (
    <GlassCard padding="md" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Link href="/calendario" className="group flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-lg" style={{ background: "linear-gradient(135deg,#f97316,#ea580c)" }}>
            <CalendarDays className="size-3.5 text-white" />
          </div>
          <span className="text-sm font-semibold capitalize">{monthLabel}</span>
          <ArrowRight className="size-3 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
        </Link>
      </div>

      {/* Grid */}
      <div>
        {/* Header dias */}
        <div className="grid grid-cols-7 gap-0.5 px-0.5 pb-1.5">
          {WEEKDAY_LABELS.map((d, i) => (
            <div key={i} className="text-center text-[10px] font-medium uppercase tracking-widest text-muted-foreground/70">
              {d}
            </div>
          ))}
        </div>

        {/* Cells */}
        <div className="grid grid-cols-7 gap-0.5">
          {grid.map((day, i) => (
            <DayCell
              key={i}
              day={day}
              onHover={(d) => setHoverDay(d)}
            />
          ))}
        </div>
      </div>

      {/* Footer com detalhes do dia hovered */}
      <div className="min-h-[44px] border-t border-border/40 pt-2">
        {hoverDay && hoverDay.events.length > 0 ? (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
              {hoverDay.date.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}
            </p>
            <ul className="mt-1 space-y-0.5">
              {hoverDay.events.slice(0, 3).map((e) => (
                <li key={e.id} className="flex items-baseline gap-2 text-xs">
                  <span className="font-mono text-muted-foreground">{new Date(e.startAt).toTimeString().slice(0, 5)}</span>
                  <span className="leading-snug">{e.title}</span>
                </li>
              ))}
              {hoverDay.events.length > 3 && (
                <li className="text-[10px] text-muted-foreground">+ {hoverDay.events.length - 3}</li>
              )}
            </ul>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground/70">passa o mouse num dia pra ver eventos</p>
        )}
      </div>
    </GlassCard>
  );
}

function DayCell({ day, onHover }: { day: CellDay; onHover: (d: CellDay | null) => void }) {
  const hasEvents = day.events.length > 0;
  const dayNumber = day.date.getDate();

  return (
    <button
      onMouseEnter={() => onHover(day)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(day)}
      className={[
        "relative grid aspect-square place-items-center rounded-md text-xs transition-colors",
        day.inMonth ? "text-foreground" : "text-muted-foreground/30",
        day.isToday
          ? "bg-orange-500/20 font-semibold text-orange-300 ring-1 ring-orange-500/40"
          : hasEvents
            ? "hover:bg-foreground/10"
            : "hover:bg-foreground/5",
      ].join(" ")}
    >
      <span>{dayNumber}</span>
      {hasEvents && (
        <span
          className={`absolute bottom-1 size-1 rounded-full ${day.isToday ? "bg-orange-300" : "bg-orange-400/80"}`}
        />
      )}
    </button>
  );
}

function buildGrid(events: MonthEvent[]): { grid: CellDay[]; monthLabel: string } {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();

  const firstDayOfMonth = new Date(year, month, 1);
  const firstWeekday = firstDayOfMonth.getDay(); // 0 = dom
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Garante 6 semanas (42 células) — visual estável
  const totalCells = 42;
  const cells: CellDay[] = [];

  // dias do mês anterior
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const d = new Date(year, month, -i);
    cells.push({ date: d, inMonth: false, isToday: false, events: [] });
  }
  // mês atual
  for (let i = 1; i <= daysInMonth; i++) {
    const d = new Date(year, month, i);
    cells.push({
      date: d,
      inMonth: true,
      isToday: d.toDateString() === today.toDateString(),
      events: [],
    });
  }
  // mês seguinte pra completar 42
  let next = 1;
  while (cells.length < totalCells) {
    const d = new Date(year, month + 1, next++);
    cells.push({ date: d, inMonth: false, isToday: false, events: [] });
  }

  // Agrupa eventos por dia (chave = YYYY-MM-DD local)
  const byDay = new Map<string, MonthEvent[]>();
  for (const e of events) {
    const d = new Date(e.startAt);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const arr = byDay.get(key) ?? [];
    arr.push(e);
    byDay.set(key, arr);
  }
  for (const cell of cells) {
    const key = `${cell.date.getFullYear()}-${cell.date.getMonth()}-${cell.date.getDate()}`;
    cell.events = byDay.get(key) ?? [];
  }

  const monthLabel = firstDayOfMonth.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return { grid: cells, monthLabel };
}
