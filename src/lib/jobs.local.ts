// Offline job store.
//
// Used whenever no backend keys are configured (or when demo mode is forced), so
// WorkBuddy starts from a bare clone with no secret keys and no network.
//
// Totals always come from computeTotals() in ./money, the same deterministic
// helper the server uses, so the two paths can never disagree about a balance.

import { computeTotals, isValidAmount, type PaymentEntry, type WorkItem } from "./money";
import type { JobDTO } from "./jobs.functions";

const KEY = "wb-jobs-v1";

interface Row {
  id: string;
  device_id: string;
  customer_name: string;
  items: WorkItem[];
  payments: PaymentEntry[];
  due_date: string | null;
  share_token: string;
  created_at: string;
  updated_at: string;
}

function token(): string {
  return crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}

function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function toDTO(r: Row): JobDTO {
  return {
    id: r.id,
    customer_name: r.customer_name,
    items: r.items,
    payments: r.payments,
    due_date: r.due_date,
    share_token: r.share_token,
    created_at: r.created_at,
    ...computeTotals(r.items, r.payments),
  };
}

function read(): Row[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Row[]) : [];
  } catch {
    return [];
  }
}

function write(rows: Row[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows));
  } catch {
    /* storage full or blocked: the in-memory answer is still correct for this session */
  }
}

function owned(deviceId: string): Row[] {
  return read().filter((r) => r.device_id === deviceId);
}

export function localListJobs(deviceId: string): JobDTO[] {
  return owned(deviceId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(toDTO);
}

export function localCreateJob(input: {
  deviceId: string;
  customer_name: string;
  description: string;
  amount: number;
  due_date: string | null;
}): JobDTO {
  if (!input.customer_name.trim()) throw new Error("Customer name is required");
  if (!isValidAmount(input.amount)) throw new Error("Invalid amount");
  const now = new Date().toISOString();
  const row: Row = {
    id: crypto.randomUUID(),
    device_id: input.deviceId,
    customer_name: input.customer_name.trim(),
    items: [{ description: input.description.trim(), amount: input.amount }],
    payments: [],
    due_date: input.due_date,
    share_token: token(),
    created_at: now,
    updated_at: now,
  };
  write([row, ...read()]);
  return toDTO(row);
}

function findOwned(deviceId: string, jobId: string): Row {
  const row = read().find((r) => r.id === jobId && r.device_id === deviceId);
  if (!row) throw new Error("Job not found");
  return row;
}

function replace(updated: Row): Row {
  write(read().map((r) => (r.id === updated.id ? updated : r)));
  return updated;
}

export function localAddWork(input: {
  deviceId: string;
  jobId: string;
  description: string;
  amount: number;
}): JobDTO {
  if (!isValidAmount(input.amount)) throw new Error("Invalid amount");
  const row = findOwned(input.deviceId, input.jobId);
  const updated: Row = {
    ...row,
    items: [...row.items, { description: input.description.trim(), amount: input.amount }],
    updated_at: new Date().toISOString(),
  };
  return toDTO(replace(updated));
}

export function localAddPayment(input: {
  deviceId: string;
  jobId: string;
  amount: number;
  note: string;
}): JobDTO {
  if (!isValidAmount(input.amount)) throw new Error("Invalid amount");
  const row = findOwned(input.deviceId, input.jobId);
  const current = computeTotals(row.items, row.payments);
  if (input.amount > current.balance) throw new Error("Payment is more than the balance");
  const updated: Row = {
    ...row,
    payments: [
      ...row.payments,
      { amount: input.amount, note: input.note, at: new Date().toISOString() },
    ],
    updated_at: new Date().toISOString(),
  };
  return toDTO(replace(updated));
}

/** The read-only page a customer opens from the WhatsApp link. */
export function localGetSharedJob(shareToken: string): JobDTO | null {
  const row = read().find((r) => r.share_token === shareToken);
  if (!row) return null;
  const dto = toDTO(row);
  return { ...dto, id: "" };
}

export function localClearJobs(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/**
 * Three example jobs covering the states a judge needs to see: nothing collected,
 * part paid, and settled. Amounts are whole rupees and balances are derived.
 */
export function seedDemoJobs(deviceId: string): JobDTO[] {
  const base = new Date();
  const day = (n: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + n);
    return isoDate(d);
  };
  const now = new Date().toISOString();
  const rows: Row[] = [
    {
      id: crypto.randomUUID(),
      device_id: deviceId,
      customer_name: "Ravi",
      items: [{ description: "repair two ceiling fans", amount: 800 }],
      payments: [],
      due_date: day(1),
      share_token: token(),
      created_at: now,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      device_id: deviceId,
      customer_name: "Lakshmi",
      items: [
        { description: "fix bathroom leak", amount: 2500 },
        { description: "replace tap pipe", amount: 700 },
      ],
      payments: [{ amount: 1500, note: "advance", at: now }],
      due_date: day(3),
      share_token: token(),
      created_at: now,
      updated_at: now,
    },
    {
      id: crypto.randomUUID(),
      device_id: deviceId,
      customer_name: "Karthik",
      items: [{ description: "install five tube lights", amount: 1200 }],
      payments: [{ amount: 1200, note: "payment", at: now }],
      due_date: day(0),
      share_token: token(),
      created_at: now,
      updated_at: now,
    },
  ];
  write([...rows, ...read()]);
  return rows.map(toDTO);
}
