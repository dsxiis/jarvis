# Jarvis Pessoal

Assistente pessoal que organiza finanças, tarefas, agenda e notas por mensagem. Você escreve no WhatsApp, Telegram ou Discord ("gastei 50 no mercado", "marca dentista quinta 15h", "lembra de cancelar a Netflix") e ele registra, consulta e avisa. O site é o painel para ver tudo.

Projeto de uso pessoal (um usuário só), publicado como referência de arquitetura. O código foi todo escrito com o Claude a partir de pedidos em português, por alguém que não programa. Ficou desligado em dezembro de 2026.

## O que faz

- **Finanças:** gastos e receitas por mensagem, contas e cartões, fatura, transferência entre contas (caixinha/cofre sai do saldo gastável), contas a pagar, assinaturas, importação de OFX/CSV, limite diário com aviso.
- **Tarefas:** criar, editar, concluir e listar por texto livre.
- **Agenda:** Google Calendar com sincronização nos dois sentidos, detecção de conflito e bloqueios recorrentes.
- **Notas:** estilo Obsidian, com `[[links]]` e backlinks.
- **Memória:** guarda datas, pessoas e preferências e lembra delas quando importa (aniversário, por exemplo).
- **Relatórios:** matinal às 6h, semanal e mensal. Seção vazia some; saldo não entra no matinal.
- **Auditoria:** toda criação ou edição gera um resumo num canal do Discord (`#financeiro`, `#tarefas`, `#calendar`, `#notas`, `#diario`).

## Arquitetura

```mermaid
flowchart TD
  WA[WhatsApp<br/>Baileys] --> FLY
  DC[Discord<br/>discord.js] --> FLY
  FLY[whatsapp-bot/<br/>Fly.io, processo persistente] -->|POST /api/inbox| BRAIN
  TG[Telegram] -->|webhook| BRAIN
  BRAIN[lib/brain.ts<br/>confere o dono, normaliza] --> AGENT
  AGENT[lib/agent<br/>Claude + 40 tools] --> DB[(Supabase Postgres<br/>Drizzle)]
  AGENT --> GC[Google Calendar]
  AGENT --> AUD[Auditoria no Discord]
  CRON[Vercel Cron<br/>relatórios, renovar watch] --> DB
  SITE[Next.js<br/>painel] --> DB
```

Dois deploys separados:

| Parte | Onde roda | Por quê |
|---|---|---|
| Site, APIs, webhooks, crons (`/`) | Vercel | Serverless dá conta de tudo que é requisição curta |
| Bots de WhatsApp e Discord (`whatsapp-bot/`) | Fly.io | Baileys e o gateway do Discord precisam de conexão aberta o tempo todo |
| Banco e login | Supabase | Postgres gerenciado + magic link |

### Como uma mensagem vira ação

1. O canal entrega a mensagem (Telegram por webhook; WhatsApp e Discord via o bot no Fly, que faz POST em `/api/inbox`).
2. `lib/brain.ts` confere se o remetente é o dono (`isOwnerFromChannel`) e descarta o resto.
3. `lib/agent/agent.ts` manda a mensagem para o Claude com o histórico curto, as memórias relevantes e ~40 ferramentas (`lib/agent/tools.ts`): `add_transaction`, `transfer_between_accounts`, `add_event`, `add_block`, `append_to_note`, `remember` e assim por diante.
4. As ferramentas gravam no Postgres pelo Drizzle e postam a auditoria no Discord.
5. A resposta volta em uma frase curta pelo mesmo canal.

Há também um classificador de intenção mais simples (`lib/nlu`, Claude Haiku), da primeira versão: abaixo de 0.5 de confiança ele pergunta "você quis dizer X?", e toda decisão fica em `nlu_decisions` para depurar.

## Estrutura

```
app/
  (app)/                 painel: hub, financeiro, tarefas, calendario, notas
  login/                 magic link
  api/
    inbox/               entrada dos bots do Fly
    telegram/            webhook + registro do webhook
    google-calendar/     OAuth, webhook de push
    finance/import/      OFX/CSV
    cron/                morning, weekly, monthly, renew-calendar-watch
lib/
  brain.ts               roteamento central
  agent/                 agente (prompt, tools, memória, alertas)
  nlu/                   classificador de intenção (v1)
  modules/               finance, tasks, calendar, notes, report
  google/                OAuth com refresh + sync incremental
  db/schema.ts           tabelas
  owner.ts               identidade do usuário único
  notify.ts              envia em qualquer canal + auditoria
whatsapp-bot/            app separado (Fly.io): Baileys + discord.js + ponte HTTP
supabase/enable-rls.sql  fecha o acesso público às tabelas
docs/
  PLAN.md                plano original e decisões
  SETUP.md               checklist de credenciais, passo a passo
  agentes.md             contexto para agentes de código
```

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind · Supabase · Drizzle ORM · Anthropic SDK · Baileys · discord.js · Telegram Bot API · Google Calendar API · Vercel · Fly.io

Tudo cabe no plano gratuito de cada serviço, menos a API da Anthropic, que é paga por uso.

## Rodar

O passo a passo das credenciais está em [docs/SETUP.md](docs/SETUP.md).

```bash
npm install
cp .env.example .env.local     # preencher
npm run db:push                # cria as tabelas no Supabase
psql "$DATABASE_URL" -f supabase/enable-rls.sql
npm run dev
```

Bots persistentes, em outro terminal:

```bash
cd whatsapp-bot
npm install
npm run dev                    # mostra o QR do WhatsApp
```

## Segurança

- Um usuário só. Os bots ignoram qualquer remetente fora de `OWNER_TELEGRAM_ID`, `OWNER_DISCORD_ID` e `OWNER_WHATSAPP_JID`; o login só aceita `OWNER_EMAIL`.
- Rode `supabase/enable-rls.sql` depois de criar as tabelas. Sem ele, qualquer pessoa com a URL do projeto lê e apaga os dados pela API pública do Supabase, inclusive os tokens do Google em `oauth_tokens`.
- O WhatsApp usa Baileys, que não é oficial. Existe risco de a conta ser banida.

## Licença

MIT
