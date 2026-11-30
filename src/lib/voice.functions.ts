import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export interface Interpretation {
  intent: "new_job" | "add_work" | "payment" | "query" | "yes" | "no" | "answer" | "unclear";
  customer_name: string | null;
  description: string | null;
  amount: number | null;
  amount_unclear: boolean;
  due_date: string | null;
  query_kind: "pending" | "owes" | "due_today" | "due_tomorrow" | "customer" | "all" | null;
  change_field: "customer_name" | "description" | "amount" | "due_date" | null;
  uncertain_fields: string[];
  english_text: string;
}

const nullableString = { type: ["string", "null"] } as const;

const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "intent", "customer_name", "description", "amount", "amount_unclear", "due_date",
    "query_kind", "change_field", "uncertain_fields", "english_text",
  ],
  properties: {
    intent: { type: "string", enum: ["new_job", "add_work", "payment", "query", "yes", "no", "answer", "unclear"] },
    customer_name: nullableString,
    description: nullableString,
    amount: { type: ["integer", "null"] },
    amount_unclear: { type: "boolean" },
    due_date: { ...nullableString, description: "YYYY-MM-DD" },
    query_kind: { type: ["string", "null"], enum: ["pending", "owes", "due_today", "due_tomorrow", "customer", "all", null] },
    change_field: { type: ["string", "null"], enum: ["customer_name", "description", "amount", "due_date", null] },
    uncertain_fields: { type: "array", items: { type: "string", enum: ["customer_name", "description", "amount", "due_date"] } },
    english_text: { type: "string" },
  },
};

const SYSTEM = `You are the language engine of WorkBuddy, a voice assistant for Indian tradespeople (electricians, plumbers, carpenters, painters, repair technicians).
Speech arrives from a speech recogniser and may be Indian English, Tamil (any regional accent, Tamil script or romanised), or Tamil-English code-switching (Tanglish). It may contain recognition errors. Interpret meaning generously; never reject because of accent or mixed language.

Return JSON only, following the schema:
- intent:
  new_job = describing a new job/agreement.
  add_work = extra/additional work on an existing customer's job ("also asked me to...", "innum oru velai").
  payment = money received from a customer ("paid", "advance", "kuduthaar", "panam vanginen").
  query = asking to see/list jobs.
  yes = confirmation ("yes", "save it", "ok", "sari", "aamaa", "seri", "podu").
  no = refusal or a request to change ("no", "illa", "vendaam", "change the price"). If they give a new value with it, fill that field too.
  answer = answering the assistant's question (use when the context says a question is being asked and the reply is just the value).
  unclear = noise, unrelated, or not understandable.
- customer_name: person's name as spoken, in Latin script (transliterate Tamil names, e.g. "ரவி" -> "Ravi"). Strip honorifics like "sir", "anna" only if clearly honorific.
- description: short work description in simple English, e.g. "repair two ceiling fans". Translate Tamil.
- amount: whole rupees ONLY if clearly stated. Understand Tamil numbers (ஐநூறு / ainooru=500, aayiram=1000, rendaayiram=2000, ezhunooru=700, ettunooru=800, "rendu nooru"=200) and Indian forms ("1.5k"=1500, "one thousand five hundred"). If an amount is mentioned but garbled, ambiguous, a range, or you are not sure, set amount=null and amount_unclear=true. NEVER guess or invent an amount.
- due_date: convert relative dates ("by Friday", "naalaikku"=tomorrow, "inniki"=today, "next week Monday") to YYYY-MM-DD using TODAY given in context; "by Friday" = the next Friday on or after today (if today is Friday, today). null if not mentioned.
- query_kind: pending (pending/unfinished/unpaid jobs), owes (who owes money / balance), due_today, due_tomorrow, customer (jobs for a named customer), all.
- change_field: when the user wants to change something, which field.
- uncertain_fields: fields you filled but are not confident about (strange-sounding names, possibly misheard words).
- english_text: the utterance rendered as plain English.
Only fill fields that the utterance actually contains.`;

export const interpretSpeech = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        text: z.string().min(1).max(1000),
        today: z.string(),
        context: z.string().max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ ok: true; result: Interpretation } | { ok: false; error: string }> => {
    const { generateResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const res = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: SYSTEM,
        input: [
          {
            role: "user",
            content: `TODAY: ${data.today}\nCONTEXT: ${data.context}\nUTTERANCE: ${data.text}`,
          },
        ],
        text: { format: { type: "json_schema", name: "interpretation", schema, strict: true } },
      });
      let out = "";
      for (const item of res.output ?? []) {
        if (item.type === "message") {
          for (const c of item.content) {
            if (c.type === "output_text") out += c.text;
          }
        }
      }
      const parsed = JSON.parse(out) as Interpretation;
      if (parsed.amount !== null && (!Number.isInteger(parsed.amount) || parsed.amount <= 0)) {
        parsed.amount = null;
        parsed.amount_unclear = true;
      }
      return { ok: true, result: parsed };
    } catch (e) {
      if (e instanceof GatewayError) {
        console.error("gateway error", e.code, e.httpStatus);
        if (e.httpStatus === 429) return { ok: false, error: "busy" };
        if (e.httpStatus === 402) return { ok: false, error: "credits" };
      } else console.error(e);
      return { ok: false, error: "failed" };
    }
  });
