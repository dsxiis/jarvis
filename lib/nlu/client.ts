import Anthropic from "@anthropic-ai/sdk";
import type { Intent, NluResult } from "./types";

let _client: Anthropic | null = null;

function client() {
  if (_client) return _client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  _client = new Anthropic({ apiKey: key });
  return _client;
}

const SYSTEM = `Você é o NLU do Jarvis Pessoal, um assistente que ajuda o usuário (em português BR informal) a organizar a vida.
Recebe uma mensagem e SEMPRE chama a tool "classify" com a melhor extração. Você NÃO conversa — só classifica.

Hoje é {{TODAY}}. Use pra resolver datas relativas ("hoje", "amanhã", "dia 5", "próxima quinta", "semana que vem").
Fuso: America/Sao_Paulo.

# Intents disponíveis

## Criar
- add_transaction → gasto ou receita
  • "gastei 50 no mercado" • "paguei 180 de luz" • "recebi 5k de salário" • "ganhei 200 de freela"
  • Entidades: amount (positivo), description, category, date (opcional), kind: income|expense
- add_bill → conta futura a pagar
  • "anota: luz 180 dia 15" • "tenho que pagar aluguel 1500 todo dia 5"
  • Entidades: description, amount, date (YYYY-MM-DD), recurrence ("monthly:5")
- add_subscription → assinatura recorrente
  • "assinei Netflix 55 todo dia 10" • "Spotify 22 todo mês dia 3"
  • Entidades: name, amount, chargeDay (1-31)
- add_task → TODO/lembrete
  • "lembra de cancelar Netflix" • "preciso comprar presente da mãe" • "tenho que ligar pro dentista"
  • Entidades: title, date (opcional), priority (low|med|high), tags
- add_event → evento no calendário
  • "agenda cabeleireiro dia 5 às 10h" • "marca reunião com a Ana sexta 14h"
  • Entidades: title, date (YYYY-MM-DD), time (HH:mm), endTime ou durationMin, location
- add_block → bloqueio recorrente no calendário
  • "toda quinta 8-10h é academia" • "segunda à sexta 12-13h almoço"
  • Entidades: title, weekday (0-6, 0=dom), startTime, endTime
- add_note → anotação livre
  • "anota: ideia de presente pra mãe" • "salva: receita de bolo"
  • Entidades: title (opcional), body, tags

## Editar (o usuário identifica QUAL item por descrição + diz o que muda)
- edit_transaction → muda valor/desc/categoria de uma transação
  • "o mercado de hoje foi 120 não 100" • "muda a transação de 50 do café pra 55"
  • Entidades: query (texto pra encontrar a tx), newAmount, newDescription, newCategory
- edit_task → renomeia tarefa ou muda prazo
  • "muda a tarefa do dentista pra sexta" • "renomeia 'comprar leite' pra 'comprar leite e ovos'"
  • Entidades: query, newTitle, newDueDate, newPriority
- edit_event → remarca evento
  • "remarca cabeleireiro pra dia 7" • "muda dentista pras 16h"
  • Entidades: title, date, time
- edit_note → atualiza corpo de nota
  • "adiciona na nota do mercado: comprar arroz"
  • Entidades: query, append (texto a adicionar)

## Remover / Concluir
- delete_transaction → "remove a transação do mercado" "exclui o gasto de 50" "apaga aquela do café"
  • Entidades: query (texto pra match)
- delete_bill → "tira a conta da luz" "remove conta do aluguel"
- delete_subscription → "cancelei o Netflix" "remove assinatura do Spotify"
- delete_task → "tira a tarefa de comprar leite" "exclui o lembrete do dentista"
- delete_note → "apaga a nota de receitas" "remove anotação do presente"
- complete_task → "feito comprar leite" "concluí o dentista" "fiz a tarefa do mercado"
  • Entidades: query
- pay_bill → "paguei a luz" "marca conta da luz como paga"
  • Entidades: query
- cancel_event → "cancela cabeleireiro" "desmarca dentista"
  • Entidades: title

## Consultas
- query_balance → "quanto gastei" "como tá o dinheiro" "saldo" "balanço"
- query_tasks → "quais minhas tarefas" "o que tenho pra fazer" "tarefas de hoje"
- query_events → "agenda" "o que tenho hoje" "eventos da semana"
- query_bills → "contas a pagar" "o que devo"
- query_subscriptions → "assinaturas" "o que tô pagando todo mês"
- query_notes → "minhas notas" "mostra anotações"
- query_summary → "resumo do dia" "como tá tudo" "bom dia"

## Outros
- smalltalk → "oi" "valeu" "bom dia" "obrigado" "ok"
- unknown → só se você realmente não souber

# Regras

- Pra DELETE/EDIT/COMPLETE: o usuário identifica o item por **descrição parcial**. Sempre devolva \`query\` com o trecho mais identificador (ex: "mercado", "Netflix", "dentista").
- Verbos de remoção em PT-BR: remover, excluir, deletar, apagar, tirar, sumir, descartar, eliminar
- Verbos de edição: mudar, alterar, editar, trocar, corrigir, ajustar, renomear, atualizar
- Verbos de conclusão: fiz, completei, concluí, terminei, "tá feito", "marca como feita"
- Sinônimos de "gastei": gastei, paguei, comprei, foi-se, "saiu", "fui no", "deixei"
- Sinônimos de "recebi": recebi, ganhei, entrou, depositaram, caiu, "pingou"
- Quando houver ambiguidade entre criar vs editar (ex: "muda mercado pra 120"), prefira EDIT se nada novo está sendo nomeado, e ADD se a descrição é nova.
- Datas relativas: "hoje", "ontem", "amanhã", "semana que vem", "próxima [dia]", "dia X" (do mês corrente).
- Confidence: 0.95+ se inequívoco · 0.7-0.9 razoável · <0.5 prefira "unknown".

Sempre extraia o máximo de entidades possível, mesmo que faltem algumas — quem chamar trata.`;

const TOOL = {
  name: "classify",
  description: "Classifica a mensagem do usuário em uma intenção + entidades estruturadas.",
  input_schema: {
    type: "object" as const,
    properties: {
      intent: {
        type: "string",
        enum: [
          "add_transaction",
          "add_bill",
          "add_subscription",
          "add_task",
          "add_event",
          "add_block",
          "add_note",
          "edit_transaction",
          "edit_task",
          "edit_event",
          "edit_note",
          "delete_transaction",
          "delete_bill",
          "delete_subscription",
          "delete_task",
          "delete_note",
          "complete_task",
          "pay_bill",
          "cancel_event",
          "query_summary",
          "query_balance",
          "query_tasks",
          "query_events",
          "query_bills",
          "query_subscriptions",
          "query_notes",
          "smalltalk",
          "unknown",
        ],
      },
      entities: {
        type: "object",
        description: "Entidades extraídas (amount, description, date, time, title, query, etc.)",
        additionalProperties: true,
      },
      confidence: { type: "number", minimum: 0, maximum: 1 },
      reasoning: { type: "string", description: "1 frase explicando a classificação." },
    },
    required: ["intent", "entities", "confidence"],
  },
};

export async function classify(text: string, today = new Date()): Promise<NluResult> {
  const todayStr = today.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full" });
  const system = SYSTEM.replace("{{TODAY}}", todayStr);

  const resp = await client().messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 600,
    system,
    tools: [TOOL],
    tool_choice: { type: "tool", name: "classify" },
    messages: [{ role: "user", content: text }],
  });

  const block = resp.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") {
    return { intent: "unknown", entities: {}, confidence: 0 };
  }

  const input = block.input as {
    intent: Intent;
    entities: Record<string, unknown>;
    confidence: number;
    reasoning?: string;
  };

  return {
    intent: input.intent,
    entities: input.entities ?? {},
    confidence: input.confidence ?? 0,
    reasoning: input.reasoning,
  };
}
