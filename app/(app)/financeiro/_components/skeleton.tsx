import { GlassCard } from "@/components/glass/glass-card";

function Bar({ className = "", w = "w-32" }: { className?: string; w?: string }) {
  return <div className={`h-3 ${w} animate-pulse rounded-full bg-foreground/10 ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-12">
      <section className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <Bar w="w-16" />
          <div className="h-12 w-72 animate-pulse rounded-lg bg-foreground/10" />
          <Bar w="w-48" />
        </div>
        <div className="h-12 w-32 animate-pulse rounded-2xl bg-foreground/10" />
      </section>
      <section>
        <Bar w="w-40" />
        <GlassCard padding="lg" className="mt-3 h-72 animate-pulse" />
      </section>
      <section className="grid gap-4 lg:grid-cols-3">
        <GlassCard padding="lg" className="h-64 animate-pulse" />
        <GlassCard padding="lg" className="h-64 animate-pulse" />
        <GlassCard padding="lg" className="h-64 animate-pulse" />
      </section>
    </div>
  );
}
