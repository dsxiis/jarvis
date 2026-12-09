/**
 * Helpers de cartão de crédito:
 * - billingCycle(closeDay, now): retorna { start, end } do ciclo atual
 * - invoiceTotal(transactions, cycle): soma das transações dentro do ciclo
 */

export interface BillingCycle {
  /** Início (inclusive): dia após o último fechamento */
  start: Date;
  /** Fim (inclusive): dia do próximo fechamento */
  end: Date;
}

/**
 * Calcula o ciclo de fatura atual baseado no dia de fechamento.
 * Ex: closeDay=10, hoje=20 jun → ciclo = 11/jun a 10/jul
 *     closeDay=10, hoje=05 jun → ciclo = 11/mai a 10/jun
 */
export function billingCycle(closeDay: number, now: Date = new Date()): BillingCycle {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const day = now.getDate();

  // Se passamos do close day desse mês: ciclo é (closeDay+1) desse mês → closeDay próximo mês
  // Se ainda não passamos: ciclo é (closeDay+1) mês passado → closeDay esse mês
  let startMonth: number;
  let endMonth: number;
  if (day > closeDay) {
    startMonth = month;
    endMonth = month + 1;
  } else {
    startMonth = month - 1;
    endMonth = month;
  }
  const start = new Date(year, startMonth, closeDay + 1, 0, 0, 0, 0);
  const end = new Date(year, endMonth, closeDay, 23, 59, 59, 999);
  return { start, end };
}

export interface CardInvoiceSummary {
  used: number;
  remaining: number | null; // null se não tem limite definido
  pct: number; // 0-100, ou 0 se sem limite
  cycle: BillingCycle;
}

export function invoiceSummary(
  totalUsed: number,
  creditLimit: number | null,
  cycle: BillingCycle
): CardInvoiceSummary {
  const remaining = creditLimit !== null ? creditLimit - totalUsed : null;
  const pct = creditLimit && creditLimit > 0 ? Math.min(100, (totalUsed / creditLimit) * 100) : 0;
  return { used: totalUsed, remaining, pct, cycle };
}
