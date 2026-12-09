import { cn } from "@/lib/utils";

export function MacWindow({
  title,
  children,
  className,
  contentClassName,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <div
      className={cn(
        "mac-window animate-window-open overflow-hidden rounded-2xl will-change-transform",
        className
      )}
      style={{ transformOrigin: "50% 80%" }}
    >
      <TitleBar title={title} />
      <div
        className={cn(
          "animate-content-in overflow-y-auto px-6 py-6 md:px-8 md:py-8",
          contentClassName
        )}
        style={{ animationDelay: "60ms" }}
      >
        {children}
      </div>
    </div>
  );
}

function TitleBar({ title }: { title: string }) {
  return (
    <div className="mac-window-titlebar relative flex h-9 items-center px-4">
      <div className="flex items-center gap-1.5">
        <TrafficLight color="#ff5f57" />
        <TrafficLight color="#febc2e" />
        <TrafficLight color="#28c840" />
      </div>
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12px] font-semibold text-foreground/85">
        {title}
      </span>
    </div>
  );
}

function TrafficLight({ color }: { color: string }) {
  return (
    <span
      className="size-3 rounded-full"
      style={{
        background: color,
        boxShadow: `inset 0 0 0 0.5px ${color}99, 0 0 0 0.5px rgba(0,0,0,0.15)`,
      }}
    />
  );
}
