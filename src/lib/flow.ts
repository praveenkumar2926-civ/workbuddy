import type { JobDTO } from "./jobs.functions";

export type Lang = "en" | "ta";
export type Field = "customer_name" | "description" | "amount" | "due_date";
export type PendingType = "new_job" | "add_work" | "payment";

export interface Pending {
  type: PendingType;
  jobId: string | null;
  customer_name: string | null;
  description: string | null;
  amount: number | null;
  due_date: string | null;
  dueSkipped: boolean;
  asking: Field | null;
  confirming: boolean;
  uncertain: Field[];
}

export function newPending(type: PendingType, jobId: string | null = null): Pending {
  return {
    type, jobId, customer_name: null, description: null, amount: null, due_date: null,
    dueSkipped: false, asking: null, confirming: false, uncertain: [],
  };
}

export function requiredFields(p: Pending): Field[] {
  if (p.type === "new_job") return ["customer_name", "description", "amount", "due_date"];
  if (p.type === "add_work") return ["customer_name", "description", "amount"];
  return ["customer_name", "amount"];
}

export function nextMissing(p: Pending): Field | null {
  for (const f of requiredFields(p)) {
    if (f === "due_date" && p.dueSkipped) continue;
    if (p[f] === null || p[f] === "") return f;
  }
  return null;
}

export function isoDate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function todayContext(d = new Date()) {
  return `${isoDate(d)} (${d.toLocaleDateString("en-IN", { weekday: "long" })})`;
}

export function dueLabel(iso: string | null, lang: Lang) {
  if (!iso) return lang === "ta" ? "தேதி இல்லை" : "no date";
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
  return date.toLocaleDateString(lang === "ta" ? "ta-IN" : "en-IN", {
    weekday: "long", day: "numeric", month: "short",
  });
}

export function findJobsByName(jobs: JobDTO[], name: string) {
  const n = name.trim().toLowerCase();
  if (!n) return [];
  return jobs.filter((j) => {
    const c = j.customer_name.toLowerCase();
    return c === n || c.includes(n) || n.includes(c);
  });
}

type Vars = Record<string, string | number>;
const S = {
  welcome: ["Welcome to WorkBuddy! Tell me about your new job.", "WorkBuddy-க்கு வரவேற்கிறோம்! உங்கள் புதிய வேலையைப் பற்றி சொல்லுங்கள்."],
  ask_customer_name: ["What is the customer's name?", "வாடிக்கையாளர் பெயர் என்ன?"],
  ask_description: ["What work needs to be done?", "என்ன வேலை செய்ய வேண்டும்?"],
  ask_amount: ["What is the agreed labour charge?", "கூலி எவ்வளவு பேசினீர்கள்?"],
  ask_due_date: ["When should this work be completed?", "இந்த வேலை எப்போது முடிக்க வேண்டும்?"],
  ask_extra: ["What extra work did {name} ask for, and for how much?", "{name} என்ன கூடுதல் வேலை சொன்னார், எவ்வளவு?"],
  ask_pay_amount: ["How much did {name} pay?", "{name} எவ்வளவு பணம் கொடுத்தார்?"],
  which_customer: ["Which customer is this for?", "இது எந்த வாடிக்கையாளருக்கு?"],
  amount_unclear: ["I couldn't hear the amount clearly. Please say the amount again.", "தொகை தெளிவாக கேட்கவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள்."],
  not_heard: ["Sorry, I couldn't hear clearly. Please move closer to the phone and repeat.", "மன்னிக்கவும், தெளிவாக கேட்கவில்லை. போனுக்கு அருகில் வந்து மீண்டும் சொல்லுங்கள்."],
  confirm_new: ["You have a job for {name}: {desc}, labour charge {amt} rupees, due {due}. Should I save this?", "{name}-க்கு ஒரு வேலை: {desc}, கூலி {amt} ரூபாய், முடிக்க வேண்டியது {due}. சேமிக்கலாமா?"],
  confirm_work: ["{name} also asked for: {desc}, {amt} rupees. The new total will be {total} rupees. Should I save this?", "{name} கூடுதல் வேலை: {desc}, {amt} ரூபாய். புதிய மொத்தம் {total} ரூபாய். சேமிக்கலாமா?"],
  confirm_pay: ["{name} paid {amt} rupees. Remaining balance will be {bal} rupees. Should I save this?", "{name} {amt} ரூபாய் கொடுத்தார். மீதி {bal} ரூபாய். சேமிக்கலாமா?"],
  say_yes: ["Please say yes to save, or tell me what to change.", "சேமிக்க 'ஆமாம்' சொல்லுங்கள், அல்லது என்ன மாற்ற வேண்டும் என்று சொல்லுங்கள்."],
  saved_job: ["Job saved successfully. Have you received any payment?", "வேலை வெற்றிகரமாக சேமிக்கப்பட்டது. ஏதாவது பணம் வாங்கினீர்களா?"],
  saved_work: ["Work added. New total is {total} rupees.", "வேலை சேர்க்கப்பட்டது. புதிய மொத்தம் {total} ரூபாய்."],
  saved_pay: ["Payment updated. {bal} rupees remaining.", "பணம் பதிவு செய்யப்பட்டது. மீதி {bal} ரூபாய்."],
  fully_paid: ["Payment updated. The job is fully paid!", "பணம் பதிவு செய்யப்பட்டது. முழு பணமும் வந்துவிட்டது!"],
  no_payment: ["Okay, no payment recorded.", "சரி, பணம் எதுவும் பதிவு செய்யவில்லை."],
  cancelled: ["Okay, I have not saved it.", "சரி, சேமிக்கவில்லை."],
  no_job: ["I couldn't find a job for {name}. Please say the customer name again.", "{name}-க்கு வேலை எதுவும் இல்லை. பெயரை மீண்டும் சொல்லுங்கள்."],
  too_much: ["That is more than the balance of {bal} rupees. Please say the amount again.", "அது மீதி {bal} ரூபாயை விட அதிகம். தொகையை மீண்டும் சொல்லுங்கள்."],
  already_paid: ["{name}'s job is already fully paid.", "{name}-ன் வேலைக்கு முழு பணமும் வந்துவிட்டது."],
  save_failed: ["I couldn't save because of a network problem. Your details are kept. Tap retry.", "நெட்வொர்க் பிரச்சனையால் சேமிக்க முடியவில்லை. விவரங்கள் வைக்கப்பட்டுள்ளன. மீண்டும் முயற்சி செய்யவும்."],
  ai_failed: ["I couldn't understand right now. Please check your network and try again.", "இப்போது புரிந்துகொள்ள முடியவில்லை. நெட்வொர்க்கை சரிபார்த்து மீண்டும் முயற்சிக்கவும்."],
  none_found: ["No jobs found.", "வேலைகள் எதுவும் இல்லை."],
  q_pending: ["You have {n} pending jobs: {list}.", "உங்களுக்கு {n} நிலுவை வேலைகள்: {list}."],
  q_owes: ["{n} customers owe you {sum} rupees in total: {list}.", "{n} பேர் மொத்தம் {sum} ரூபாய் தர வேண்டும்: {list}."],
  q_due: ["Due {when}: {list}.", "{when} முடிக்க வேண்டியவை: {list}."],
  q_customer: ["{name}: total {total} rupees, paid {paid}, balance {bal}.", "{name}: மொத்தம் {total} ரூபாய், கொடுத்தது {paid}, மீதி {bal}."],
  q_all: ["You have {n} jobs.", "உங்களுக்கு {n} வேலைகள் உள்ளன."],
  tomorrow: ["tomorrow", "நாளை"],
  today: ["today", "இன்று"],
} satisfies Record<string, [string, string]>;

export type StringKey = keyof typeof S;

export function t(lang: Lang, key: StringKey, vars: Vars = {}) {
  const s = S[key][lang === "ta" ? 1 : 0];
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}

export function askFor(p: Pending, field: Field, lang: Lang) {
  const name = p.customer_name ?? "";
  if (field === "customer_name" && p.type !== "new_job") return t(lang, "which_customer");
  if (p.type === "add_work" && (field === "description" || field === "amount") && p.description === null)
    return t(lang, "ask_extra", { name });
  if (p.type === "payment" && field === "amount") return t(lang, "ask_pay_amount", { name });
  return t(lang, `ask_${field}` as StringKey);
}

export function readback(p: Pending, job: JobDTO | undefined, lang: Lang) {
  const name = p.customer_name ?? "";
  if (p.type === "new_job")
    return t(lang, "confirm_new", { name, desc: p.description ?? "", amt: p.amount ?? 0, due: dueLabel(p.due_date, lang) });
  if (p.type === "add_work")
    return t(lang, "confirm_work", { name, desc: p.description ?? "", amt: p.amount ?? 0, total: (job?.total ?? 0) + (p.amount ?? 0) });
  return t(lang, "confirm_pay", { name, amt: p.amount ?? 0, bal: (job?.balance ?? 0) - (p.amount ?? 0) });
}

export type QueryKind = "pending" | "owes" | "due_today" | "due_tomorrow" | "customer" | "all";

export function runQuery(jobs: JobDTO[], kind: QueryKind, lang: Lang, customer: string | null, now = new Date()) {
  let list: JobDTO[] = [];
  let say = "";
  const join = (js: JobDTO[]) => js.map((j) => `${j.customer_name}, ${j.items[0]?.description ?? ""}`).join("; ");
  if (kind === "pending") {
    list = jobs.filter((j) => j.balance > 0);
    say = list.length ? t(lang, "q_pending", { n: list.length, list: join(list) }) : t(lang, "none_found");
  } else if (kind === "owes") {
    list = jobs.filter((j) => j.balance > 0);
    const sum = list.reduce((s, j) => s + j.balance, 0);
    say = list.length
      ? t(lang, "q_owes", { n: new Set(list.map((j) => j.customer_name.toLowerCase())).size, sum, list: list.map((j) => `${j.customer_name} ${j.balance}`).join(", ") })
      : t(lang, "none_found");
  } else if (kind === "due_today" || kind === "due_tomorrow") {
    const d = new Date(now);
    if (kind === "due_tomorrow") d.setDate(d.getDate() + 1);
    const iso = isoDate(d);
    list = jobs.filter((j) => j.due_date === iso);
    say = list.length ? t(lang, "q_due", { when: t(lang, kind === "due_today" ? "today" : "tomorrow"), list: join(list) }) : t(lang, "none_found");
  } else if (kind === "customer" && customer) {
    list = findJobsByName(jobs, customer);
    say = list.length
      ? list.map((j) => t(lang, "q_customer", { name: j.customer_name, total: j.total, paid: j.paid, bal: j.balance })).join(" ")
      : t(lang, "none_found");
  } else {
    list = jobs;
    say = t(lang, "q_all", { n: jobs.length });
  }
  return { list, say };
}
