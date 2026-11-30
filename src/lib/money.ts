// Deterministic money maths. All amounts are whole rupees.
export interface WorkItem {
  description: string;
  amount: number;
}
export interface PaymentEntry {
  amount: number;
  note: string;
  at: string;
}

export const MAX_AMOUNT = 10_000_000;

export function isValidAmount(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= MAX_AMOUNT;
}

export function computeTotals(items: WorkItem[], payments: PaymentEntry[]) {
  const total = items.reduce((s, i) => s + i.amount, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return { total, paid, balance: total - paid };
}

/** A payment is allowed only when it is a valid amount and does not exceed the balance. */
export function canRecordPayment(items: WorkItem[], payments: PaymentEntry[], amount: number) {
  if (!isValidAmount(amount)) return false;
  return amount <= computeTotals(items, payments).balance;
}

export function formatINR(n: number) {
  return "₹" + n.toLocaleString("en-IN");
}
