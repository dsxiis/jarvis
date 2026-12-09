# Jarvis Pessoal — Contexto pro Claude

## O que é

Hub pessoal do dono. Único usuário. Organiza finanças, tarefas, calendário (Google), notas
estilo Obsidian, e dispara relatório matinal. O dono interage principalmente por **mensagens
em linguagem natural** em WhatsApp, Telegram ou Discord. Site é a visualização.

O dono **não programa**. Toda alteração técnica é descrita por ele e implementada pelo Claude.
Filosofia: tudo grátis, todas as features funcionando de forma básica desde a v1, iterar mexendo.

## Arquitetura

```
Canais (WhatsApp/Telegram/Discord)
   ↓
Adaptadores → IncomingMessage normalizado
   ↓
lib/brain.ts: classifica via Claude Haiku → roteia → executa módulo
   ↓
Módulos (finance/tasks/calendar/notes) escrevem em Supabase + postam audit log no Discord
   ↓
Site Next.js (dashboard read-only por enquanto)
```

## Stack

- **Next.js 15** (TypeScript, App Router) — site + API + crons + webhooks
- **Supabase** — Postgres + Storage + Auth (magic link)
- **Drizzle ORM** — schema em `lib/db/schema.ts`
- **Tailwind + shadcn-ish + Liquid Glass** — visual Apple/Linear, light + dark
- **Claude Haiku** (Anthropic SDK) — NLU/intent extraction
- **Baileys** + **discord.js** — bots persistentes (rodam no Fly.io, app `whatsapp-bot/`)
- **Telegram Bot API** — webhook em `/api/telegram/webhook`
- **Google Calendar API** — OAuth + watch (push) + sync incremental

## Layout do código

```
app/
  (app)/                  # rotas autenticadas (layout com nav)
    page.tsx              # dashboard
    financeiro/page.tsx
    tarefas/page.tsx
    calendario/page.tsx
    notas/page.tsx
    notas/[slug]/page.tsx
  login/page.tsx
  api/
    telegram/webhook       # Telegram envia aqui
    telegram/set-webhook   # helper pra registrar webhook
    discord/webhook        # stub p/ slash commands (gateway roda no Fly)
    inbox                  # bots persistentes (WhatsApp + Discord no Fly) entregam aqui
    finance/import         # OFX/CSV upload
    google-calendar/oauth/{start,callback}
    google-calendar/webhook
    cron/morning-report    # 6h SP (9h UTC)
    cron/renew-calendar-watch  # a cada 6 dias
components/
  glass/glass-card.tsx
  ui/button.tsx
  nav.tsx
  theme-provider.tsx
  theme-toggle.tsx
lib/
  brain.ts                 # CÉREBRO — roteamento central
  notify.ts                # envia msg em qualquer canal + Discord audit
  owner.ts                 # single-user identity
  utils.ts                 # cn, brl, relativeDate
  db/
    schema.ts              # tabelas Drizzle
    client.ts
  nlu/
    types.ts               # Intent + NluResult
    client.ts              # classify(text) → Haiku tool use
  adapters/types.ts
  google/
    auth.ts                # OAuth2 client com auto-refresh
    sync.ts                # syncCalendar + ensureWatch
  modules/
    finance.ts             # add_transaction/bill/subscription + queries
    tasks.ts               # add/complete + query
    calendar.ts            # add/edit/cancel evento + add_block + queries
    notes.ts               # add note com tags/links
    report.ts              # buildMorningReport
middleware.ts              # auth gate (Supabase)
drizzle.config.ts
drizzle/migrations/        # geradas com npm run db:generate
vercel.json                # crons
whatsapp-bot/              # APP SEPARADO (deploy Fly.io)
  src/index.ts             # express bridge + start{WhatsApp,Discord}
  src/whatsapp.ts          # Baileys
  src/discord.ts           # discord.js gateway
  fly.toml
  Dockerfile
docs/PLAN.md               # plano original (brainstorming)
```

## Como rodar localmente

```bash
npm install
cp .env.example .env.local   # preencher os valores
npm run db:push              # aplica schema no Supabase (DEV)
npm run dev                  # Next.js em :3000

# Em outra aba, os bots persistentes:
cd whatsapp-bot
npm install
WEB_API_BASE_URL=http://localhost:3000 WHATSAPP_BRIDGE_SECRET=... npm run dev
# Escaneia o QR no WhatsApp → Aparelhos conectados.
```

## Deploy

- **Vercel** (auto via push pra `main` no GitHub) — site, APIs, crons
- **Fly.io** (`cd whatsapp-bot && fly deploy`) — bots persistentes
- **Supabase** (gerenciado, sem deploy) — DB + Auth + Storage

## Convenções

- **Português** em todo texto visível pro dono (UI, mensagens dos bots, audit no Discord)
- **Single-user**: `lib/owner.ts` resolve user_id único; `isOwnerFromChannel` bloqueia comandos de outros remetentes
- **Audit no Discord**: toda criação/edição posta um resumo em `#financeiro`/`#tarefas`/`#calendar`/`#notas`. Cron 6h posta resumo em `#diario`
- **NLU bedrock**: confidence < 0.5 → bot pergunta "você quis dizer X?". Toda decisão fica em `nlu_decisions` pra debug
- **Saldo NÃO entra no relatório matinal** (preferência explícita do dono)
- **Recorrência em contas**: string `"monthly:DD"` (todo dia DD) ou `"weekly:WD"`
- **Bloqueios de calendário** (academia etc): tabela `calendar_blocks`, `weekday` 0-6 (0=dom)

## Variáveis de ambiente (resumo — ver `.env.example` pra detalhes)

- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`
- Owner: `OWNER_EMAIL`, `OWNER_TELEGRAM_ID`, `OWNER_DISCORD_ID`, `OWNER_WHATSAPP_JID`
- Anthropic: `ANTHROPIC_API_KEY`
- Telegram: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
- Discord: `DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY`, `DISCORD_APPLICATION_ID`, `DISCORD_CHANNEL_*` (5 canais)
- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_CALENDAR_WEBHOOK_TOKEN`
- Bridges: `WEB_API_BASE_URL`, `WHATSAPP_BRIDGE_URL`, `WHATSAPP_BRIDGE_SECRET`
- Cron: `CRON_SECRET`
- Public: `NEXT_PUBLIC_SITE_URL`

## Próximas fases (pós-MVP)

1. **Open Finance** (Pluggy/Belvo) — quando topar pagar
2. **OCR de cupom fiscal** via foto
3. **Detecção automática de assinaturas** no extrato
4. **Grafo visual** de notas
5. **Edição inline** no site (criar transação direto pelo dashboard)
6. **PWA mobile**
7. **Metas / projeções financeiras**

## Decisões importantes (não mude sem perguntar)

- **WhatsApp via Baileys (não oficial)**: O dono aceitou o risco de banimento pra usar conta pessoal por QR code, em vez de comprar chip dedicado pra Cloud API
- **TypeScript**: O dono não tem opinião, só quer funcional — escolhido por simplicidade do stack JS unificado
- **Anotações estilo Obsidian** (`[[link]]`): preferência explícita sobre tags soltas ou pastas
- **Calendar Nível 3** (sync bidirecional + bloqueios + conflitos): preferência explícita pra ter no MVP
- **Relatório matinal 6:00 sem saldo, sem motivacional**: cada seção suprimida se vazia
- **Discord = audit feed + canal de entrada**: replica visual do site, e o dono também manda comando por lá
