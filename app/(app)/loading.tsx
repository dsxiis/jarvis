import { GlassCard } from "@/components/glass/glass-card";

export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="h-3 w-16 animate-pulse rounded-full bg-foreground/10" />
        <div className="h-10 w-72 animate-pulse rounded-lg bg-foreground/10" />
      </div>
      <GlassCard padding="lg" className="h-64 animate-pulse" />
      <GlassCard padding="lg" className="h-48 animate-pulse" />
    </div>
  );
}
