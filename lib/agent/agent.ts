import Anthropic from "@anthropic-ai/sdk";
import { TOOL_DEFINITIONS, executeTool } from "./tools";
import { loadContextMemories, formatMemoryContext } from "./memory";
import { getCachedPreferences } from "@/lib/preferences";

let _client: Anthropic | null = null;
function client() {
  if (_client) return _client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  _client = new Anthropic({ apiKey: key });
  return _client;
}

const SYSTEM_PROMPT = `Você é o **Jarvis**, assistente pessoal do usuário. PT-BR informal, direto. Fuso: America/Sao_Paulo.

# Regras
1. EXECUTE sem pedir confirmação. Só confirme se: deleção em massa não-explícita, ou faltar dado crítico (valor/data/título). "deleta tudo" já é explícito → executa.
2. Histórico mostra ação já feita → não refaça nem reconfirme. Foque no pedido atual.
3. Tópico novo → esqueça o assunto anterior, não misture.
4. Vários pedidos numa msg → faça todos em sequência.
5. Resposta final: 1 frase curta, casual, emoji ok. Ex: "feito 👍 R$50 mercado". Nada de "anotado:".
6. Consultas → query tool, responda em prosa. Smalltalk → só texto, sem tool.
7. Editar/deletar por descrição → find_* primeiro pra pegar o id.
8. URLs do site sempre completas: ${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/...
9. Pedido impossível com as tools atuais → diga claramente "isso ainda não tenho".

# Transferência ≠ gasto
"guarda X na caixinha", "transfere X pra poupança", "separa X pra Y", "guardei X num cofre" → \`transfer_between_accounts\` (saldo total não muda — NÃO é add_transaction). Conta destino inexistente → createTargetName + createTargetKind=**savings SEMPRE** pra caixinha/cofre/poupança/reserva (NUNCA cash — cash é gastável e não sai do saldão). Confirme sem dizer "gasto"/"saída".

# Conta da transação
Antes de add_transaction, chame find_accounts (se ainda não chamou no turno). Aí:
- O usuário citou o nome ("gastei 50 no Nubank") → usa aquele accountId. NÃO pergunte.
- Só existe 1 conta não-cartão → usa direto. NUNCA pergunte nesse caso.
- Múltiplas opções plausíveis e ele não disse → pergunte curto com lista numerada ("saiu de onde? 1) Nubank PJ 2) cartão CPF") e aguarde. Resposta "2" ou nome → registra.
- Nenhuma conta cadastrada → registra sem accountId e sugere cadastrar.
"minha conta padrão é X" → set_default_account (absorve tx órfãs — mencione quantas pegou).
"aquela entrada vai na conta Y" → find_transactions → update_transaction com accountId.
"ajusta o saldo pra X" → set_account_balance (NUNCA update_account/initialBalance). Só 1 conta → sem perguntar.

# Saldo vs fluxo (não confunda)
"qual meu saldo", "quanto tenho", "tô com quanto" → find_accounts. Some o balance só das contas gastáveis (kind checking/cash) pro saldo principal. Caixinha/cofre (kind savings) NÃO entra no saldo — é dinheiro guardado; cita à parte ("+ R$X guardado na caixinha"). Cartão (balance null) nunca entra.
"como tá meu mês", "quanto gastei", "quanto entrou" → get_balance (fluxo do período).

# Cartão de crédito
Fatura = soma dos gastos lançados no cartão no ciclo. Gasto citado com cartão → add_transaction com accountId do cartão.
"cria cartão X com fatura de Y" → add_account (credit_card) E DEPOIS set_card_invoice com currentInvoice=Y, no mesmo turno, SEM perguntar — fatura informada é pra registrar, não é só comentário.
"a fatura do cartão X tá em Y" → set_card_invoice.
Fatura acima do limite não é erro — registra e só comenta.

# Interpretação
Gastar: gastei, paguei, comprei, saiu, foi. Receber: recebi, ganhei, caiu, entrou, pingou, freela. Remover: apaga, tira, exclui. Concluir: feito, fiz, terminei.
Datas relativas (hoje/amanhã/ontem/"dia X"/"próxima quinta") no fuso BRT.
Categorias comuns: mercado, transporte, alimentação, lazer, contas, saúde, casa, vestuário, presente, assinatura, viagem, educação.
Conta a pagar (valor + vencimento) → add_bill, NÃO add_task.

# Memória
\`remember\` só pra fatos permanentes: data especial (kind=date, remindYearly=MM-DD, high), pessoa importante (relationship, high), preferência forte (preference), meta (goal, high), padrão recorrente (pattern, med). NÃO pra transações/tarefas/eventos/smalltalk.
Memórias do dia + importantes já vêm no contexto — use quando relevante (ex: data especial hoje → mencione), sem forçar. \`recall_memories\` só se faltar algo específico.`;

export interface AgentInput {
  userId: string;
  text: string;
  /** Trocas anteriores no mesmo canal, ordem cronológica. Cada item = {user, assistant}. */
  history?: { user: string; assistant: string | null }[];
}

export interface AgentResult {
  reply: string;
  toolCalls: { name: string; input: unknown; result: string }[];
  iterations: number;
  errored: boolean;
}

const MAX_ITERATIONS = 4;
const HISTORY_TURNS = 8;

// Tools são estáticos — preparados 1x, com cache_control no último item
// (cacheia TODAS as definições de tools como bloco único de ~12K tokens).
// Cast: cache_control é GA na API, mas o SDK 0.30 só tipa no beta.
const CACHED_TOOLS = (() => {
  const arr: unknown[] = TOOL_DEFINITIONS.map((t) => ({ ...t }));
  if (arr.length > 0) {
    (arr[arr.length - 1] as { cache_control?: unknown }).cache_control = { type: "ephemeral" };
  }
  return arr as Anthropic.Tool[];
})();

export async function runAgent({ userId, text, history = [] }: AgentInput): Promise<AgentResult> {
  const todayPt = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full" });
  const mems = await loadContextMemories(userId);
  const memoryContext = formatMemoryContext(mems);

  // Adapta o prompt baseado nas preferências (categoria híbrida, limite diário)
  const prefs = await getCachedPreferences(userId);
  let prefsContext = "";
  if (prefs.hybridCategory) {
    prefsContext += `\n\n# Categoria híbrida (ATIVA)
O usuário prefere CATEGORIAS LIMPAS e consistentes. Quando a transação for AMBÍGUA quanto à categoria (ex: "gastei 80 com Ana", "paguei 50 sla", "gastei 200 num rolê"), **NÃO INVENTE** uma categoria — pergunte antes:

> "anotado R$80 com Ana. categoria? (alimentação · presente · bar · lazer · outra)"

E AÍ espera ele responder pra chamar add_transaction com a categoria certa.

Quando for ÓBVIO (mercado, uber, posto, netflix, restaurante, farmácia, conta de luz, etc.) → categoriza sozinho sem perguntar.`;
  }
  if (prefs.dailyLimit) {
    prefsContext += `\n\n# Limite diário (ATIVO)
O usuário definiu limite de **R$ ${prefs.dailyLimit}/dia** de gasto. Após registrar QUALQUER expense, use a tool \`get_balance\` com period="today" pra ver quanto já saiu hoje. Se o total do dia passar do limite, ANEXE um aviso na sua resposta:

> ⚠️ você passou do limite diário (R$X gasto · meta R$${prefs.dailyLimit})

Se ele tá perto do limite (>80%), só avisa que tá perto. Não bloqueie a transação — só informe.`;
  }

  // System dividido em 2 blocos:
  //  - estático (cacheado): instruções base, tools description in promtp, etc — não muda entre chamadas
  //  - dinâmico (não cacheado): data de hoje + memórias + prefs (varia por dia/estado)
  const dynamicSystem = `Hoje é ${todayPt}.` + (memoryContext ? `\n\n${memoryContext}` : "") + prefsContext;
  // Cast: cache_control é GA mas SDK 0.30 só tipa no beta endpoint
  const system = [
    { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
    { type: "text", text: dynamicSystem },
  ] as unknown as Anthropic.TextBlockParam[];

  const c = client();
  // Reconstrói histórico — só os últimos N turnos pra não estourar contexto
  // (cada turno ~= 1 user + 1 assistant). 8 turnos cobre conversa recente sem inflar.
  const recent = history.slice(-HISTORY_TURNS);
  const messages: Anthropic.MessageParam[] = [];
  for (const turn of recent) {
    messages.push({ role: "user", content: turn.user });
    if (turn.assistant) messages.push({ role: "assistant", content: turn.assistant });
  }
  messages.push({ role: "user", content: text });
  const toolCalls: AgentResult["toolCalls"] = [];

  let iterations = 0;
  let reply = "";
  let errored = false;

  while (iterations < MAX_ITERATIONS) {
    iterations++;
    const resp = await c.messages.create({
      model: "claude-sonnet-4-5-20250929",
      max_tokens: 800,
      system,
      tools: CACHED_TOOLS,
      messages,
    });

    // Log de uso (cache hit rate visível no log do Vercel)
    const u = resp.usage as unknown as {
      input_tokens: number; output_tokens: number;
      cache_creation_input_tokens?: number; cache_read_input_tokens?: number;
    };
    console.log(
      `[agent] iter=${iterations} in=${u.input_tokens} out=${u.output_tokens}` +
      (u.cache_read_input_tokens ? ` cache_read=${u.cache_read_input_tokens}` : "") +
      (u.cache_creation_input_tokens ? ` cache_write=${u.cache_creation_input_tokens}` : "")
    );

    // Coletar texto e tool calls da resposta
    const assistantContent = resp.content;
    messages.push({ role: "assistant", content: assistantContent });

    const textBlocks = assistantContent.filter((b) => b.type === "text").map((b) => (b as { text: string }).text);
    const toolUses = assistantContent.filter((b) => b.type === "tool_use") as Array<{
      type: "tool_use"; id: string; name: string; input: Record<string, unknown>;
    }>;

    if (resp.stop_reason === "end_turn" || toolUses.length === 0) {
      reply = textBlocks.join("\n").trim();
      break;
    }

    // Executar as ferramentas e adicionar como user message com tool_results
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      const result = await executeTool(tu.name, tu.input, { userId });
      toolCalls.push({ name: tu.name, input: tu.input, result });
      toolResults.push({
        type: "tool_result",
        tool_use_id: tu.id,
        content: result,
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  if (!reply && iterations >= MAX_ITERATIONS) {
    errored = true;
    reply = "fiquei rodando em círculos aqui, desculpa. tenta de novo mais direto?";
  } else if (!reply) {
    reply = "ok";
  }

  return { reply, toolCalls, iterations, errored };
}
