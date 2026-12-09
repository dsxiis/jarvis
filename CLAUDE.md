# Jarvis Pessoal

Hub pessoal do dono (único usuário): finanças, tarefas, calendário Google e notas estilo Obsidian, com relatório matinal. O comando é por mensagem em linguagem natural (WhatsApp, Telegram, Discord); o site é só a visualização. O dono não programa: descreve a mudança e o Claude implementa. Filosofia: tudo grátis, tudo funcionando de forma básica desde a v1.

## Armadilhas e decisões (não mude sem perguntar)

- Dois deploys separados: o site, as APIs e os crons vão para a Vercel (push em `main`); os bots persistentes (Baileys e discord.js, em `whatsapp-bot/`) vão para o Fly.io com `fly deploy`. Mexer em um não atualiza o outro.
- WhatsApp usa Baileys, que não é oficial. O dono aceitou o risco de banimento para usar a conta pessoal por QR code em vez de chip dedicado na Cloud API.
- Single-user: `lib/owner.ts` resolve o user_id único e `isOwnerFromChannel` bloqueia comando de outro remetente. Não afrouxar.
- Mensagem passa por `lib/brain.ts` (Claude Haiku classifica a intenção). Com confidence abaixo de 0.5 o bot pergunta "você quis dizer X?". Toda decisão fica em `nlu_decisions`, para depurar.
- Toda criação ou edição posta um resumo de auditoria no Discord (`#financeiro`, `#tarefas`, `#calendar`, `#notas`); o cron das 6h posta em `#diario`.
- Relatório matinal às 6h (9h UTC): sem saldo, sem frase motivacional, e seção vazia é suprimida. É preferência explícita do dono.
- Recorrência de conta é string `"monthly:DD"` ou `"weekly:WD"`. Bloqueios de calendário ficam em `calendar_blocks`, com `weekday` 0 a 6 (0 = domingo).
- Calendar nível 3 (sync bidirecional, bloqueios, conflitos) é requisito do MVP. Notas usam `[[link]]` estilo Obsidian, não tags soltas nem pastas.
- Todo texto visível para o dono (UI, bots, auditoria) em português.
- RLS ligado em todas as tabelas de `public`, sem policy. O app lê pelo Drizzle como `postgres`, que ignora RLS; a chave anon só faz login. Tabela nova: rodar `supabase/enable-rls.sql`.
- Banco de dev: `npm run db:push` aplica o schema direto no Supabase; migrations geradas com `npm run db:generate`.

## Detalhe

Arquitetura, layout do código, como rodar, lista de variáveis de ambiente e fases futuras estão em `docs/agentes.md`. Variáveis exatas: `.env.example`. Plano original: `docs/PLAN.md`.
