import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { computeTotals, isValidAmount, type PaymentEntry, type WorkItem } from "./money";

export interface JobDTO {
  id: string;
  customer_name: string;
  items: WorkItem[];
  payments: PaymentEntry[];
  due_date: string | null;
  share_token: string;
  created_at: string;
  total: number;
  paid: number;
  balance: number;
}

const deviceSchema = z.string().min(16).max(64);
const amountSchema = z.number().refine(isValidAmount, "Invalid amount");

interface Row {
  id: string;
  customer_name: string;
  items: unknown;
  payments: unknown;
  due_date: string | null;
  share_token: string;
  created_at: string;
}

function toDTO(r: Row): JobDTO {
  const items = (Array.isArray(r.items) ? r.items : []) as WorkItem[];
  const payments = (Array.isArray(r.payments) ? r.payments : []) as PaymentEntry[];
  return {
    id: r.id,
    customer_name: r.customer_name,
    items,
    payments,
    due_date: r.due_date,
    share_token: r.share_token,
    created_at: r.created_at,
    ...computeTotals(items, payments),
  };
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function loadOwned(deviceId: string, jobId: string) {
  const sb = await db();
  const { data, error } = await sb
    .from("jobs")
    .select("*")
    .eq("id", jobId)
    .eq("device_id", deviceId)
    .maybeSingle();
  if (error) throw new Error("Could not load job");
  if (!data) throw new Error("Job not found");
  return { sb, row: data as Row };
}

export const listJobs = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ deviceId: deviceSchema }).parse(d))
  .handler(async ({ data }) => {
    const sb = await db();
    const { data: rows, error } = await sb
      .from("jobs")
      .select("*")
      .eq("device_id", data.deviceId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error("Could not load jobs");
    return (rows as Row[]).map(toDTO);
  });

export const createJob = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        deviceId: deviceSchema,
        customer_name: z.string().trim().min(1).max(120),
        description: z.string().trim().min(1).max(500),
        amount: amountSchema,
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const sb = await db();
    const { data: row, error } = await sb
      .from("jobs")
      .insert({
        device_id: data.deviceId,
        customer_name: data.customer_name,
        items: [{ description: data.description, amount: data.amount }],
        payments: [],
        due_date: data.due_date,
      })
      .select("*")
      .single();
    if (error) throw new Error("Could not save job");
    return toDTO(row as Row);
  });

export const addWork = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        deviceId: deviceSchema,
        jobId: z.string().uuid(),
        description: z.string().trim().min(1).max(500),
        amount: amountSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { sb, row } = await loadOwned(data.deviceId, data.jobId);
    const items = [...toDTO(row).items, { description: data.description, amount: data.amount }];
    const { data: updated, error } = await sb
      .from("jobs")
      .update({ items: items as unknown as Json, updated_at: new Date().toISOString() })
      .eq("id", data.jobId)
      .select("*")
      .single();
    if (error) throw new Error("Could not update job");
    return toDTO(updated as Row);
  });

export const addPayment = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        deviceId: deviceSchema,
        jobId: z.string().uuid(),
        amount: amountSchema,
        note: z.string().max(200),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { sb, row } = await loadOwned(data.deviceId, data.jobId);
    const current = toDTO(row);
    if (data.amount > current.balance) throw new Error("Payment is more than the balance");
    const payments = [
      ...current.payments,
      { amount: data.amount, note: data.note, at: new Date().toISOString() },
    ];
    const { data: updated, error } = await sb
      .from("jobs")
      .update({ payments: payments as unknown as Json, updated_at: new Date().toISOString() })
      .eq("id", data.jobId)
      .select("*")
      .single();
    if (error) throw new Error("Could not update payment");
    return toDTO(updated as Row);
  });

export const getSharedJob = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().min(8).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const sb = await db();
    const { data: row } = await sb
      .from("jobs")
      .select("id, customer_name, items, payments, due_date, share_token, created_at")
      .eq("share_token", data.token)
      .maybeSingle();
    if (!row) return null;
    const dto = toDTO(row as Row);
    return { ...dto, id: "" };
  });
