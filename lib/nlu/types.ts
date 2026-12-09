export type Intent =
  // criar
  | "add_transaction"
  | "add_bill"
  | "add_subscription"
  | "add_task"
  | "add_event"
  | "add_block"
  | "add_note"
  // editar
  | "edit_transaction"
  | "edit_task"
  | "edit_event"
  | "edit_note"
  // remover / completar
  | "delete_transaction"
  | "delete_bill"
  | "delete_subscription"
  | "delete_task"
  | "delete_note"
  | "complete_task"
  | "pay_bill"
  | "cancel_event"
  // consultas
  | "query_summary"
  | "query_balance"
  | "query_tasks"
  | "query_events"
  | "query_bills"
  | "query_subscriptions"
  | "query_notes"
  // outros
  | "smalltalk"
  | "unknown";

export interface NluResult {
  intent: Intent;
  entities: Record<string, unknown>;
  confidence: number;
  reasoning?: string;
}
