# Jarvis Pessoal — Plano de Implementação (MVP)

## Contexto

O dono quer um **hub pessoal de organização da vida** — finanças, calendário, tarefas, anotações, relatório diário — controlado principalmente por **mensagens em linguagem natural** em WhatsApp, Telegram e Discord, com um **site web** como visualização e edição central. O problema central é desorganização financeira; o sistema é desenhado pra crescer e virar um "Jarvis" diário completo.

Filosofia explícita: tudo gratuito no MVP, todas as funcionalidades funcionando de forma básica desde a v1 ("fatia fina vertical"), e iterar mexendo. O dono não programa — Claude implementa tudo, ele dirige por descrição.

---

## Arquitetura (visão geral)

```
┌──────────────────────────────────────────────────────────────┐
│                    CANAIS DE ENTRADA                          │
│   WhatsApp (Baileys)   Telegram (Bot API)   Discord (Bot)    │
└──────────────┬─────────────────┬──────────────────┬──────────┘
               │                 │                  │
               ▼                 ▼                  ▼
        ┌─────────────────────────────────────────────────┐
        │  Adaptadores de Mensagem (normalizam pra format │
        │  comum: {user, channel, text, timestamp, attach})│
        └────────────────────┬────────────────────────────┘
                             ▼
        ┌─────────────────────────────────────────────────┐
        │  CÉREBRO (Next.js API @ Vercel)                 │
        │  ┌─────────────────────────────────────────┐    │
        │  │  NLU — Claude API (Haiku)               │    │
        │  │  Extrai intent + entities da mensagem   │    │
        │  └────────────────┬────────────────────────┘    │
        │                   ▼                              │
        │  ┌─────────────────────────────────────────┐    │
        │  │  Router de Comando                      │    │
        │  │  → finance / tasks / calendar / notes   │    │
        │  └────────────────┬────────────────────────┘    │
        │                   ▼                              │
        │  ┌──────────────────────────────────────────┐   │
        │  │  Módulos de domínio                      │   │
        │  │  finance | tasks | calendar | notes      │   │
        │  └────────────────┬─────────────────────────┘   │
        └───────────────────┼─────────────────────────────┘
                            ▼
        ┌─────────────────────────────────────────────────┐
        │  Supabase (Postgres + Storage + Auth)           │
        └────────────────────┬────────────────────────────┘
                             ▼
        ┌─────────────────────────────────────────────────┐
        │  SAÍDAS                                          │
        │  • Site Next.js (dashboard)                     │
        │  • Resposta no canal de origem                  │
        │  • Discord audit log (#financeiro, #diario,...) │
        │  • Cron 6h → relatório matinal (Tele+Whats)     │
        │  • Google Calendar (criar/editar/sync)          │
        └─────────────────────────────────────────────────┘
```

### Topologia de hospedagem

| Componente | Onde roda | Por quê |
|---|---|---|
| Site + API + Cérebro + Webhooks Telegram/Discord | **Vercel** (Next.js) | Grátis, deploy automático, serverless |
| Bot WhatsApp (Baileys) | **Fly.io** free tier | Precisa conexão persistente — não dá em serverless |
| Banco + Auth + Storage | **Supabase** free tier | Postgres 500MB + Storage 1GB + Auth pronto |
| Cron (relatório matinal, renovação watch Calendar) | **Vercel Cron** | Grátis |
| NLU | **Claude API (Haiku)** | Centavos/mês no volume pessoal |
| Repositório / CI | **GitHub** | Grátis, integra com Vercel |

---

## Stack

- **Linguagem**: TypeScript (front + back)
- **Framework**: Next.js 15 (App Router) — front e API juntos
- **UI**: Tailwind CSS + shadcn/ui + Framer Motion (animações)
- **Estilo visual**: Apple/Linear + Liquid Glass, light + dark mode
- **DB ORM**: Drizzle (TypeScript-first, simples) sobre Postgres do Supabase
- **Auth**: Supabase Auth (magic link via e-mail — single user, só o dono)
- **Bots**:
  - WhatsApp: `@whiskeysockets/baileys` (Node)
  - Telegram: `grammy` ou `node-telegram-bot-api`
  - Discord: `discord.js`
- **NLU**: SDK oficial Anthropic (`@anthropic-ai/sdk`), com tool-use estruturado

---

## Módulos (todos no MVP — fatia fina)

### 1. Financeiro
- **Entrada manual via mensagem**: "gastei 50 no mercado", "recebi 5k de salário", "paguei luz 180"
- **Categorização automática** via NLU (mercado, transporte, lazer, contas, etc.) — editável depois no site
- **Upload de extrato OFX/CSV** no site → reconcilia transações
- **Contas a pagar** (criação manual + recorrências básicas: "todo dia 10 paga luz")
- **Saldo calculado** (entradas − saídas, com correção via reconciliação de extrato)
- **Site**: dashboard com saldo, gastos do mês por categoria (gráfico), transações recentes, contas a vencer

### 2. Tarefas (TODOs estilo ClickUp básico)
- **Criação por mensagem**: "lembra de cancelar Netflix", "preciso comprar presente da mãe"
- **Atributos**: título, data opcional, prioridade opcional, status (aberto/feito), tags
- **Site**: lista filtrável, drag-and-drop pra reordenar, marcar como feito
- **Comando de listar**: "quais minhas tarefas hoje?"

### 3. Google Calendar (Nível 3 — bidirecional)
- **Criar via mensagem**: "agenda cabeleireiro dia 5 às 10h"
- **Editar/cancelar**: "remarca pra dia 7", "cancela dentista"
- **Sync bidirecional**: eventos criados direto no celular aparecem no Jarvis (via Google Calendar Push Notifications / watch channel, renovado por cron a cada 6 dias)
- **Detecção de conflito** ao agendar
- **Bloqueios recorrentes**: "toda quinta 8-10h é academia, não marca nada"
- **Site**: visualização semanal/mensal

### 4. Anotações (estilo Obsidian/Notion)
- **Criação por mensagem**: "anota: ideia de presente pra mãe"
- **Markdown** com `[[link]]` entre notas e `#tags`
- **Backlinks** automáticos (toda nota mostra quem aponta pra ela)
- **Site**: editor de notas, lista filtrável por tag, busca full-text
- **Grafo de conexões**: nice-to-have, pode entrar em refino

### 5. Relatório Matinal
- **Dispara às 6:00 AM** via Vercel Cron
- **Entrega ativa**: Telegram + WhatsApp (push direto)
- **Log do mesmo conteúdo**: postado em `#diario` no Discord
- **Conteúdo dinâmico** — só aparece seção que tem dado:
  - "Bom dia" curto (sem motivacional fixa)
  - Contas vencendo hoje / atrasadas
  - Tarefas pra hoje
  - Eventos do dia + lembrete de eventos chegando essa semana
  - Assinaturas cobrando hoje / essa semana
  - Resumo de ontem: total gasto + top categoria
- **Saldo NÃO entra** (preferência explícita)

### 6. Discord Audit Feed
- Servidor pessoal privado do dono com canais:
  - `#financeiro` — cada transação postada quando criada
  - `#tarefas` — toda task criada/concluída
  - `#calendar` — eventos criados/editados
  - `#notas` — notas criadas
  - `#diario` — log do relatório matinal
- **Não é apenas log** — bot também aceita comandos no Discord como input

---

## Modelo de dados (resumido)

Tabelas principais no Supabase:

- `users` (1 linha — só o dono, mas estruturado pra multi-user no futuro)
- `accounts` (contas bancárias, cartões — onde o dinheiro está)
- `transactions` (data, valor, descrição, categoria, account_id, source: msg|ofx|manual)
- `categories` (mercado, transporte, etc., customizáveis)
- `bills` (contas a pagar: descrição, valor, data, recorrência, status)
- `subscriptions` (assinaturas: nome, valor, dia de cobrança, status ativa)
- `tasks` (título, due_date, status, priority, tags[])
- `calendar_events` (cache local dos eventos do Google Calendar, com sync token)
- `calendar_blocks` (bloqueios recorrentes — "quinta 8-10h academia")
- `notes` (markdown body, tags[], links[] derivados)
- `messages_log` (toda mensagem recebida nos bots — auditoria + debug do NLU)
- `nlu_decisions` (intent extraído, confidence, ação tomada — pra você corrigir quando errar)
- `oauth_tokens` (tokens Google Calendar criptografados)

Storage no Supabase:
- `extratos/` — OFX/CSV que você sobe
- `anexos/` — futuro: fotos de cupom fiscal

---

## NLU — como entende as mensagens

Cada mensagem recebida vai pro Claude Haiku com um **system prompt estruturado** que pede pra extrair:

```json
{
  "intent": "add_transaction" | "add_task" | "add_event" | "add_note"
          | "query_balance" | "query_tasks" | "list_subscriptions" | ...,
  "entities": { "amount": 50, "description": "mercado", "date": "hoje", ... },
  "confidence": 0.0-1.0
}
```

Se confidence baixa → bot pergunta de volta ("você quis dizer X?"). Se alta → executa direto e responde confirmando. Toda decisão fica logada em `nlu_decisions` pra você corrigir os erros e a gente refinar prompts.

---

## Autenticação e segurança

- **Site**: Supabase Auth com magic link (clica num link no e-mail, entra). Single user, só seu e-mail entra.
- **Bots**: cada bot tem seu identificador do canal (seu user_id do Telegram, seu número no WhatsApp, seu user_id no Discord) salvos em variáveis de ambiente — **só aceita comando se vier de você**, qualquer outro remetente é ignorado/silenciado.
- **Tokens Google e tokens dos bots**: armazenados criptografados no Supabase, secret keys nas env vars do Vercel/Fly.
- **HTTPS** em tudo (Vercel e Fly fornecem por padrão).

---

## Custos esperados (free tier MVP)

| Serviço | Custo | Limite |
|---|---|---|
| Vercel | R$ 0 | Hobby grátis suficiente |
| Supabase | R$ 0 | 500MB DB + 1GB Storage |
| Fly.io | R$ 0 | 3 VMs shared-cpu grátis |
| Telegram | R$ 0 | Ilimitado |
| Discord | R$ 0 | Ilimitado |
| WhatsApp (Baileys) | R$ 0 | Usa sua conta |
| Claude API (Haiku) | ~R$ 1-5/mês | Baixíssimo no seu volume |
| Google Calendar API | R$ 0 | Free tier generoso |
| **Total** | **~R$ 1-5/mês** | Praticamente zero |

---

## Arquivos / pastas críticos (a serem criados)

```
jarvis/
├── apps/
│   ├── web/                  # Next.js (site + API + cron + bots Tele/Discord)
│   │   ├── app/              # Páginas (dashboard, financeiro, tarefas, notas, calendar)
│   │   ├── components/       # UI (shadcn/ui + Liquid Glass components próprios)
│   │   ├── api/              # Webhooks Telegram + Discord, endpoints REST
│   │   ├── cron/             # Vercel cron (relatório matinal, renovar watches)
│   │   └── lib/
│   │       ├── nlu/          # Cliente Claude + system prompts por intent
│   │       ├── adapters/     # Adaptadores Telegram/Discord/WhatsApp → formato comum
│   │       ├── modules/      # finance/, tasks/, calendar/, notes/, report/
│   │       └── db/           # Drizzle schema + queries
│   └── whatsapp-bot/         # App separado p/ Fly.io (Baileys)
│       └── src/index.ts      # Mantém sessão, encaminha pro web via HTTP
├── packages/
│   └── shared/               # Tipos + utils compartilhados (intents, entities)
└── infra/
    ├── supabase/             # Migrations Drizzle
    └── fly/                  # fly.toml do bot WhatsApp
```

---

## Verificação (como vamos saber que funcionou)

1. **Smoke test por canal**: mandar "gastei 10 no café" em cada um dos 3 bots → ver a transação aparecendo no site E no canal Discord `#financeiro` E o bot respondendo "anotado, R$10 em alimentação"
2. **Relatório matinal manual**: trigger no Vercel "executar cron agora" às 14h um dia → relatório chegar no Telegram + WhatsApp + Discord
3. **Calendar end-to-end**: mandar "agenda cabeleireiro amanhã às 10h" → evento aparecer no Google Calendar real do celular → criar um evento no celular → 1 min depois aparecer no site (sync)
4. **Upload OFX**: subir um extrato no site → transações listadas com sugestão de reconciliação
5. **Nota com link**: "anota: ideia de presente da mãe [[lista-presentes]]" → backlink aparecer na nota `lista-presentes`
6. **Auth**: tentar acessar o site sem login → bloqueado → magic link no e-mail → entra

---

## Fora do escopo do MVP (próximas fases)

1. **Open Finance** (Pluggy/Belvo) — integração bancária OAuth quando topar pagar
2. **OCR de cupom fiscal** via foto
3. **Assinaturas com detecção automática** no extrato
4. **Grafo visual** de notas
5. **App mobile** (PWA já cobre razoavelmente bem por enquanto)
6. **Metas financeiras** e projeções
7. **Notificações push** no navegador
