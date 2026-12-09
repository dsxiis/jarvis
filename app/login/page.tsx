"use client";

import { GlassCard } from "@/components/glass/glass-card";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { createBrowserClient } from "@supabase/ssr";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key);
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);

  async function sendLink() {
    const supabase = getSupabase();
    if (!supabase) {
      toast.error("Supabase não configurado. Configure as variáveis de ambiente.");
      return;
    }
    setSending(true);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    setSending(false);
    if (error) toast.error(error.message);
    else toast.success("Magic link enviado pro seu e-mail.");
  }

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <GlassCard padding="lg" className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2">
          <Sparkles className="size-5" />
          <span className="font-semibold tracking-tight">Jarvis Pessoal</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight">Entrar</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Digite seu e-mail. Você vai receber um magic link.
        </p>

        <div className="mt-6 space-y-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
            className="w-full rounded-xl border border-input bg-background/40 px-4 py-2.5 text-sm outline-none ring-ring focus:ring-2"
          />
          <Button onClick={sendLink} disabled={!email || sending} className="w-full" size="lg">
            {sending ? "Enviando…" : "Enviar magic link"}
          </Button>
        </div>
      </GlassCard>
    </main>
  );
}
