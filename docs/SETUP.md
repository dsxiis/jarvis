# Setup do Jarvis — passo a passo

Esse documento é o que você precisa fazer pra ligar tudo. Cada passo tem uma checkbox — vai preenchendo conforme avança. Ao final você terá um `.env.local` completo + tudo deployado.

> **Importante:** os passos abaixo são tudo que precisa de ação humana (criar contas, autenticar). Toda a parte de código já está pronta.

---

## ✅ Checklist geral

- [ ] 1. Criar conta Supabase + projeto + pegar credenciais
- [ ] 2. Criar bot do Telegram via @BotFather
- [ ] 3. Criar aplicação + bot no Discord Developer Portal
- [ ] 4. Criar servidor pessoal do Discord com 5 canais
- [ ] 5. Pegar chave da Anthropic API
- [ ] 6. Criar projeto no Google Cloud + habilitar Calendar API + criar OAuth client
- [ ] 7. Conta Vercel + linkar GitHub
- [ ] 8. Conta Fly.io + instalar `flyctl`
- [ ] 9. Preencher `.env.local` com tudo
- [ ] 10. Rodar `npm run db:push` (cria schema)
- [ ] 11. Deploy Vercel (push pra `main`)
- [ ] 12. Deploy Fly.io (`cd whatsapp-bot && fly deploy`)
- [ ] 13. Registrar webhook do Telegram
- [ ] 14. Autorizar Google Calendar (visitar `/api/google-calendar/oauth/start` logado)
- [ ] 15. Testar smoke tests

---

## 1) Supabase

1. Vai em https://supabase.com → "Start your project" → cria com seu Google
2. **New project** → nome "jarvis-pessoal" → região mais perto (São Paulo se tiver) → senha forte (guarda num gerenciador)
3. Após criar, abre **Settings → API**:
   - `Project URL` → vai pra `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → vai pra `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` (clica em "reveal") → vai pra `SUPABASE_SERVICE_ROLE_KEY`
4. **Settings → Database → Connection string → URI** → copia, troca `[YOUR-PASSWORD]` pela senha real → vai pra `DATABASE_URL`
5. **Authentication → Providers**: deixa o Email ligado (já vem). **Email → confirm email** desliga (é magic link).
6. **Authentication → URL Configuration**: adiciona `http://localhost:3000` e depois `https://seu-site.vercel.app` na lista de redirect URLs

---

## 2) Telegram Bot

1. Abre o Telegram → procura **@BotFather**
2. Digita `/newbot`
3. Dá um nome ao bot (ex: "Meu Jarvis") e um username único terminando em `bot` (ex: `meujarvis_bot`)
4. BotFather te dá o **token** → vai pra `TELEGRAM_BOT_TOKEN`
5. Inventa uma string aleatória (ex: 32 chars random) pra `TELEGRAM_WEBHOOK_SECRET`
6. Pega seu **user ID** do Telegram: abre @userinfobot e ele te fala → vai pra `OWNER_TELEGRAM_ID`

---

## 3) Discord — aplicação + bot

1. Vai em https://discord.com/developers/applications → **New Application** → nome "Jarvis Pessoal"
2. **Bot** (menu lateral) → **Add Bot**
3. **Privileged Gateway Intents**: liga **Message Content Intent** (precisa pra ler mensagens nos canais)
4. **Reset Token** → copia → vai pra `DISCORD_BOT_TOKEN`
5. **General Information** → `Application ID` → vai pra `DISCORD_APPLICATION_ID`, `Public Key` → `DISCORD_PUBLIC_KEY`
6. **OAuth2 → URL Generator**: marca `bot` em scopes; em permissions marca **Send Messages**, **Read Message History**, **Embed Links**, **View Channels**. Copia a URL gerada e abre — vai pedir pra escolher um servidor (criado no passo 4)

## 4) Servidor Discord (audit feed)

1. No app Discord, cria um **servidor pessoal** chamado "Jarvis" (ícone + → Criar meu próprio)
2. Cria 5 canais de texto: `#financeiro`, `#tarefas`, `#calendar`, `#notas`, `#diario`
3. Convida o bot (URL do passo 3.6)
4. **Pega os IDs**: ative o "Modo desenvolvedor" em Configurações de usuário → Avançado. Clica com botão direito em cada canal → "Copiar ID do canal":
   - `#financeiro` → `DISCORD_CHANNEL_FINANCEIRO`
   - `#tarefas` → `DISCORD_CHANNEL_TAREFAS`
   - `#calendar` → `DISCORD_CHANNEL_CALENDAR`
   - `#notas` → `DISCORD_CHANNEL_NOTAS`
   - `#diario` → `DISCORD_CHANNEL_DIARIO`
5. Botão direito no servidor → "Copiar ID do servidor" → `DISCORD_GUILD_ID`
6. Botão direito no seu próprio nome → "Copiar ID do usuário" → `OWNER_DISCORD_ID`

---

## 5) Anthropic API

1. Vai em https://console.anthropic.com → cria conta (ou loga com a mesma do Claude Code)
2. **API Keys** → **Create Key** → nome "jarvis-pessoal" → copia → vai pra `ANTHROPIC_API_KEY`
3. Bota uns créditos (R$ 5-10 é mais que suficiente — Haiku é centavos por mês)

---

## 6) Google Calendar OAuth

1. Vai em https://console.cloud.google.com → cria projeto "Jarvis Pessoal"
2. **APIs & Services → Library** → busca **Google Calendar API** → **Enable**
3. **APIs & Services → OAuth consent screen**:
   - User Type: **External**
   - App name: Jarvis Pessoal
   - Support email: seu e-mail
   - Scopes: adiciona `.../auth/calendar.events` e `.../auth/calendar.readonly`
   - Test users: seu próprio e-mail
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Type: **Web application**
   - Name: jarvis-web
   - Authorized redirect URIs: `http://localhost:3000/api/google-calendar/oauth/callback` e depois `https://seu-site.vercel.app/api/google-calendar/oauth/callback`
   - Copia `Client ID` → `GOOGLE_CLIENT_ID` e `Client Secret` → `GOOGLE_CLIENT_SECRET`
5. Inventa uma string aleatória pra `GOOGLE_CALENDAR_WEBHOOK_TOKEN`

> **Importante:** o webhook do Google Calendar (push notification) só funciona em **URL pública com HTTPS**. Em localhost, sync acontece só quando você manda comando — em produção (Vercel) o sync é em tempo real.

---

## 7) Vercel

1. Vai em https://vercel.com → loga com GitHub
2. Quando o repo estiver no GitHub (passo "Deploy"), **Import Project**
3. Em **Environment Variables** cola tudo do seu `.env.local` (sem o `WEB_API_BASE_URL` ainda — esse é pro Fly)
4. Após o primeiro deploy, pega a URL `https://jarvis-pessoal-xxx.vercel.app` e adiciona em:
   - `NEXT_PUBLIC_SITE_URL` (Vercel env)
   - `GOOGLE_REDIRECT_URI` (Vercel env, atualiza pra URL de prod)
   - Redirect URI no Google Cloud (passo 6.4)
   - Redirect URLs do Supabase (passo 1.6)
5. Gera `CRON_SECRET` (string random) e bota nas envs Vercel

---

## 8) Fly.io (bots persistentes)

1. Vai em https://fly.io → cria conta
2. Instala CLI: `curl -L https://fly.io/install.sh | sh`
3. `flyctl auth login`
4. No diretório do projeto: `cd whatsapp-bot && flyctl launch --no-deploy --name jarvis-bots --region gru --copy-config`
5. Cria o volume pra session do WhatsApp: `flyctl volumes create auth_state --region gru --size 1`
6. Bota os secrets:
   ```
   flyctl secrets set \
     WEB_API_BASE_URL=https://seu-site.vercel.app \
     WHATSAPP_BRIDGE_SECRET=mesmo-secret-do-vercel \
     DISCORD_BOT_TOKEN=seu-token \
     OWNER_DISCORD_ID=seu-id
   ```
7. `flyctl deploy`
8. Pega a URL `https://jarvis-bots.fly.dev` e bota em `WHATSAPP_BRIDGE_URL` nas envs do Vercel
9. **Pega o QR do WhatsApp**: `flyctl logs` → vai aparecer um QR ASCII → escaneia com WhatsApp → Aparelhos conectados
10. Após conectar, manda uma mensagem pro seu próprio número e olha o log — vai aparecer o JID (algo tipo `5511999999999@s.whatsapp.net`) → bota em `OWNER_WHATSAPP_JID` no Vercel

---

## 9) Preencher `.env.local`

Copia o `.env.example` para `.env.local` e preenche tudo coletado acima. **Não commite esse arquivo.**

---

## 10) Aplicar schema no Supabase

```bash
npm run db:push
```

Isso cria todas as tabelas. Se preferir migrations versionadas: `npm run db:generate` e depois `npm run db:migrate`.

---

## 11) Deploy Vercel

1. `git push origin main` — Vercel deploya automaticamente
2. Aguarda o build verde

## 12) Deploy Fly.io

`cd whatsapp-bot && flyctl deploy`

---

## 13) Registrar webhook Telegram

Após o deploy:
```
curl https://seu-site.vercel.app/api/telegram/set-webhook
```

Resposta esperada: `{"ok":true,"result":true,"description":"Webhook was set"}`

## 14) Autorizar Google Calendar

Logado no site (`https://seu-site.vercel.app/login` → magic link), visite:

```
https://seu-site.vercel.app/api/google-calendar/oauth/start
```

Concede as permissões. O webhook do Calendar é criado pelo cron `renew-calendar-watch` na próxima execução (ou rode manualmente via dashboard Vercel).

---

## 15) Smoke tests

1. **Telegram**: manda "gastei 10 no café" → recebe resposta "anotado: -R$ 10,00..." → vê transação em `/financeiro` → vê mensagem em `#financeiro` do Discord
2. **Discord**: digita "anota: ideia de presente da mãe" num canal qualquer do seu servidor (o bot tá vendo) → nota criada → aparece em `/notas`
3. **WhatsApp**: manda "lembra de cancelar Netflix" pro número que registrou → tarefa criada
4. **Calendar**: "agenda cabeleireiro amanhã às 10h" → evento aparece no Google Calendar do seu celular
5. **Sync reverso**: cria evento direto no Calendar do celular → 1 min depois aparece no site
6. **Cron**: dashboard Vercel → Crons → "Run now" no `/api/cron/morning-report`

---

## Custos esperados

| Serviço | Custo | Limite |
|---|---|---|
| Vercel | Grátis | Hobby tier |
| Supabase | Grátis | 500MB DB + 1GB Storage |
| Fly.io | Grátis | shared-cpu-1x + 1GB volume |
| Anthropic Haiku | ~R$ 1-5/mês | Cobrado por token |
| Telegram | Grátis | — |
| Discord | Grátis | — |
| WhatsApp Baileys | Grátis | Usa sua conta |
| Google Calendar | Grátis | — |
