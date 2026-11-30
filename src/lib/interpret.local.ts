// On-device language engine.
//
// The hosted model (./voice.functions.ts) is the better interpreter, but it needs
// a backend. This module keeps the whole voice journey working with no keys and
// no network: it reads the same utterances a tradesperson speaks in Indian
// English, Tamil script or romanised Tamil, and returns the same Interpretation
// shape the conversation engine already consumes.
//
// It is deliberately conservative: it never invents an amount. When money is
// mentioned but not readable it sets amount_unclear so the assistant asks again.

import type { Interpretation } from "./voice.functions";

type Intent = Interpretation["intent"];
type QueryKind = NonNullable<Interpretation["query_kind"]>;
type ChangeField = NonNullable<Interpretation["change_field"]>;
type TrackedField = "customer_name" | "description" | "amount" | "due_date";

const TAMIL = "\u0B80-\u0BFF";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"“”‘’()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const YES_WORDS = new Set([
  "yes", "yep", "yeah", "yess", "yesss", "yaa", "y", "ok", "okay", "okey", "sari", "seri",
  "shari", "aamaa", "aama", "ama", "aam", "haan", "haanji", "han", "podu", "pudu", "save",
  "confirm", "correct", "right", "fine", "done", "sure", "adi", "attangaalam", "vayya",
  "\u0B86\u0BBE\u0BAE\u0BCD", "\u0B86\u0BAE\u0BBE", "\u0B9A\u0BB0\u0BBF", "\u0B86", "\u0B95\u0BC1\u0BB1\u0BBF",
]);
const NO_WORDS = new Set([
  "no", "nope", "nor", "illa", "illaa", "illai", "illae", "vida", "vidaama", "vendaam",
  "venda", "venam", "vena", "dont", "cancel", "stop", "leave", "na", "nahi",
  "\u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BBE\u0BAE\u0BCD", "\u0B87\u0BB2\u0BCD\u0BB2", "\u0B87\u0BB2\u0BCD\u0BB2\u0BC8",
  "\u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BBE", "\u0BA4\u0BC7\u0BB5\u0BC8\u0BAF\u0BBF\u0BB2",
]);
// Words that carry no preference of their own, so "yes save it saar" still reads as yes.
const NEUTRAL_WORDS = new Set([
  "it", "that", "this", "the", "only", "please", "kindly", "saar", "sir", "da", "di", "dai",
  "machan", "do", "all", "job", "thing", "then", "so", "ji", "ah", "mm", "okayy",
]);

function yesNo(n: string): "yes" | "no" | null {
  const words = n.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 5) return null;
  const allYes = words.every((w) => YES_WORDS.has(w) || NEUTRAL_WORDS.has(w));
  const allNo = words.every((w) => NO_WORDS.has(w) || NEUTRAL_WORDS.has(w));
  if (allYes && !allNo) return "yes";
  if (allNo && !allYes) return "no";
  return null;
}

// ---- amounts -------------------------------------------------------------

const PHRASE_AMOUNTS: [string, number][] = [
  ["rendu ayiram", 2000], ["rendaayiram", 2000], ["rendaayiramo", 2000], ["rendhu ayiram", 2000],
  ["moondru ayiram", 3000], ["moondraayiram", 3000], ["moondru ayiramo", 3000],
  ["naayiram", 4000], ["naaayiram", 4000], ["naalayiram", 4000],
  ["ainooru", 500], ["ainuru", 500], ["ainur", 500], ["ainooru", 500], ["aynooru", 500],
  ["anburu", 600], ["aanburu", 600], ["arulavu", 600],
  ["ezhunooru", 700], ["ezhunur", 700], ["ezhunuru", 700], ["ezhunooro", 700],
  ["ettunooru", 800], ["ettunur", 800], ["ettunuru", 800], ["ettanooru", 800],
  ["patanayiram", 10000], ["pathinayiram", 10000], ["pathinaayiram", 10000],
  ["onraayiram", 1000], ["aayiram", 1000], ["ayiram", 1000], ["ayiramo", 1000], ["onraayiramo", 1000],
  ["rendu nooru", 200], ["rendu nooru", 200], ["rendanooru", 200],
  ["moondru nooru", 300], ["moodhu nooru", 300], ["moondranooru", 300],
  ["kaanu nooru", 400], ["kaanooru", 400],
  ["nuuru", 100], ["nooru", 100], ["noopu", 100], ["nooru", 100],
  ["ten thousand", 10000], ["one thousand", 1000], ["two thousand", 2000], ["three thousand", 3000],
  ["four thousand", 4000], ["five thousand", 5000],
  ["one hundred", 100], ["two hundred", 200], ["three hundred", 300], ["four hundred", 400],
  ["five hundred", 500], ["six hundred", 600], ["seven hundred", 700], ["eight hundred", 800],
  ["nine hundred", 900], ["a hundred", 100], ["hundred", 100], ["thousand", 1000],
];

const SORTED_PHRASES = [...PHRASES_FIX(PHRASE_AMOUNTS)].sort((a, b) => b[0].length - a[0].length);

function PHRASES_FIX(list: [string, number][]): [string, number][] {
  const seen = new Map<string, number>();
  for (const [phrase, value] of list) if (!seen.has(phrase)) seen.set(phrase, value);
  return [...seen.entries()];
}

function phraseAmount(n: string): { amount: number; matched: string } | null {
  const padded = ` ${n} `;
  for (const [phrase, value] of SORTED_PHRASES) {
    if (padded.includes(` ${phrase} `)) return { amount: value, matched: phrase };
  }
  return null;
}

const DIGITS = /(\d[\d,]*(?:\.\d+)?)\s*(k\b|000\b)?/gi;

function digitAmount(n: string): { amount: number; matched: string } | null {
  let best: { amount: number; matched: string } | null = null;
  for (const m of n.matchAll(DIGITS)) {
    const whole = m[1] ?? "";
    const suffix = m[2];
    const before = m.index === undefined ? "" : n.slice(Math.max(0, m.index - 1), m.index);
    if (before === "/" || n.slice((m.index ?? 0) + whole.length, (m.index ?? 0) + whole.length + 1) === "/") continue;
    const plain = Number(whole.replace(/,/g, ""));
    if (!Number.isFinite(plain) || plain <= 0) continue;
    const isYear = !suffix && plain >= 1900 && plain <= 2100;
    if (isYear) continue;
    const amount = Math.round(plain * (suffix ? 1000 : 1));
    best = { amount, matched: m[0] };
  }
  return best;
}

const MONEY_WORDS = /(rupees|rupee|rs\.?|₹|panam|money|rakal|rogal|வரவா|ரூபாய்)/;

function findAmount(n: string): { amount: number | null; unclear: boolean; matched: string | null } {
  const digits = digitAmount(n);
  if (digits) return { amount: digits.amount, unclear: false, matched: digits.matched };
  const phrase = phraseAmount(n);
  if (phrase) return { amount: phrase.amount, unclear: false, matched: phrase.matched };
  if (MONEY_WORDS.test(n)) return { amount: null, unclear: true, matched: null };
  return { amount: null, unclear: false, matched: null };
}

// ---- customer name -------------------------------------------------------

const HONORIFICS = ["sir", "saar", "sarr", "anna", "akka", "dai", "da", "di", "ji", "garu", "macha", "machan", "buddy", "workbuddy"];
const NAME_STOPS = new Set(["the", "a", "an", "my", "me", "him", "her", "this", "that", "job", "work", "new", "for", "to", "and", "with", "who", "what", "all", "today", "tomorrow", "pending", "owes", "paid", "payment", "rupees", "rs", "due", "show", "list", "fix", "repair"]);

function stripHonorifics(name: string): string {
  let words = name.split(" ").filter(Boolean);
  while (words.length > 1 && HONORIFICS.includes(words[words.length - 1] ?? "")) words = words.slice(0, -1);
  return words.join(" ");
}

function tidyName(raw: string): string {
  const cleaned = raw.replace(/[^a-z\u0B80-\u0BFF'\- ]/gi, "").trim();
  const noSuffix = cleaned
    .replace(new RegExp(`(${TAMIL}{1,20})(க்கு|க்கு|க்ககு|க்கா|கககு|கா|ளை|ஐ|ஓ|வா|ஓட)$`, "u"), "$1")
    .trim();
  const stripped = stripHonorifics(noSuffix);
  if (stripped.length < 2) return "";
  if (NAME_STOPS.has(stripped)) return "";
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

function findName(
  n: string,
  known: string[],
): { name: string; weak: boolean; matched: string } | null {
  for (const k of known) {
    const kk = k.toLowerCase();
    if (!kk) continue;
    const re = new RegExp(`(^|[^a-z${TAMIL}])${kk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z${TAMIL}]|$)`, "i");
    if (re.test(n)) return { name: k, weak: false, matched: kk };
  }

  const patterns: [RegExp, number][] = [
    [new RegExp(`(^|\\s)(?:for|customer)\\s+([a-z${TAMIL}]+)`, "i"), 2],
    [new RegExp(`(^|\\s)to\\s+([a-z${TAMIL}]+)`, "i"), 2],
    [new RegExp(`(^|\\s)(?:name is|name's|peyar|per)\\s+((?:[a-z${TAMIL}]+\\s?){1,2})`, "i"), 2],
    [new RegExp(`(^|\\s)([a-z${TAMIL}]{2,20})\\s+(?:ku|kku|kkuku|kka|kkag|ge|ki|ke|kaga)\\b`, "i"), 2],
    [new RegExp(`([${TAMIL}]{2,20})(?:க்கு|க்கு|க்ககு|க்கா)`, "u"), 1],
    [new RegExp(`(^|\\s)([a-z${TAMIL}]{2,20})\\s+(?:saar|sir|anna)\\b`, "i"), 2],
  ];

  for (const [re, group] of patterns) {
    const m = re.exec(n);
    const raw = m?.[group];
    if (!raw) continue;
    const name = tidyName(raw);
    if (!name || hasWorkWords(name)) continue;
    const weak = !known.some((k) => k.toLowerCase() === name.toLowerCase());
    return { name, weak, matched: (m?.[0] ?? "").trim() };
  }
  return null;
}

// ---- description ---------------------------------------------------------

const LEAD_INS = [
  "tell me about", "i want to", "i want a", "i want", "i have a", "i have", "note down",
  "note", "add a", "add", "create", "write down", "write", "record", "save a", "save",
  "a new job", "new job", "job for", "there is a", "there is", "please",
];

const FILLER_WORDS = new Set([
  "for", "to", "the", "a", "an", "my", "me", "i", "he", "she", "we", "you", "your", "his",
  "her", "it", "this", "that", "customer", "rupees", "rupee", "rs", "₹", "labour", "labor",
  "charge", "charges", "kindly", "sir", "saar", "ji", "and", "asked", "said", "want", "need",
  "only", "make", "do", "give", "job", "also", "extra", "additional", "innum", "innuma",
  "kooduthal", "mattum", "one", "more", "again", "buddy", "workbuddy", "tell", "about",
  "agreed", "total", "amount", "price", "with", "of", "on", "at", "by", "is", "are", "was",
  "will", "have", "has", "naalaikku", "inniki", "tomorrow", "today",
]);

const LOW_INFORMATION = new Set(["new", "job", "work", "yes", "no", "ok", "fix", "repair", "paid", "payment"]);

function findDescription(n: string, remove: string[]): string | null {
  let text = ` ${n} `;
  for (const r of remove) {
    if (!r) continue;
    text = text.split(` ${r} `).join(" ");
  }
  let trimmed = text.trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const lead of LEAD_INS) {
      if (trimmed.startsWith(lead)) {
        trimmed = trimmed.slice(lead.length).trim();
        changed = true;
      }
    }
  }
  const words = trimmed
    .split(" ")
    .map((w) => w.replace(/[^\w\u0B80-\u0BFF'-]/g, ""))
    .filter((w) => w.length > 1 && !FILLER_WORDS.has(w) && !/^\d+$/.test(w));
  if (words.length === 0) return null;
  if (words.length === 1 && LOW_INFORMATION.has(words[0] ?? "")) return null;
  return words.join(" ");
}

// ---- due date ------------------------------------------------------------

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const TAMIL_WEEKDAYS: [string, number][] = [
  ["kayiru", 0], ["gnayiru", 0], ["ஞாயிறு", 0],
  ["thingal", 1], ["singara", 1], ["திஙகட", 1],
  ["sevagai", 2], ["sevvaigai", 2], ["சவ்வாய்", 2],
  ["poosai", 3], ["puthan", 3], ["budhan", 3], ["புதன்", 3],
  ["vyazham", 4], ["vyyazham", 4], ["வியாழக", 4],
  ["veeli", 5], ["velli", 5], ["veLLi", 5], ["வெளிலி", 5],
  ["sani", 6], ["shani", 6], ["சனி", 6],
];

function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function findDue(n: string, todayIso: string): string | null {
  const base = new Date(`${todayIso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return null;
  const shift = (days: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return isoDate(d);
  };

  if (/(^|\s)(tomorrow|tomorow|tomorrow's|naalaikku|naalai|naale|nalaikku|நாளகக|நாளை)(\s|$)/i.test(n)) return shift(1);
  if (/(^|\s)(today|inniki|iniki|innikku|idhuvu|இன்ற|இன்று)(\s|$)/i.test(n)) return shift(0);
  if (/(^|\s)next week(\s|$)/i.test(n)) return shift(7);
  if (/(^|\s)next month(\s|$)/i.test(n)) return shift(30);

  const inDays = /(?:in|within|after)\s+(\d+)\s*(day|days)/i.exec(n);
  if (inDays?.[1]) {
    const count = Number(inDays[1]);
    if (Number.isFinite(count)) return shift(count);
  }

  for (const [word, index] of TAMIL_WEEKDAYS) {
    if (n.includes(word.toLowerCase())) {
      const delta = (index - base.getDay() + 7) % 7;
      return shift(delta);
    }
  }
  for (let i = 0; i < WEEKDAYS.length; i += 1) {
    const word = WEEKDAYS[i];
    if (!word) continue;
    if (new RegExp(`(^|\\s)(?:by |on |next )?${word}(\\s|$)`, "i").test(n)) {
      const delta = (i - base.getDay() + 7) % 7;
      return shift(delta);
    }
  }
  return null;
}

// ---- change requests -----------------------------------------------------

function findChange(n: string): ChangeField | null {
  if (!/(change|wrong|incorrect|correct|instead|not that|actually|edit|say again|rectify|maar|thappu)/i.test(n)) return null;
  if (/(price|amount|charge|rate|cost|thogai|thoka|வரவா|தொகை)/i.test(n)) return "amount";
  if (/(name|peyar|per|பெயர)/i.test(n)) return "customer_name";
  if (/(date|due|when|tarike|நாள|தேத)/i.test(n)) return "due_date";
  if (/(work|description|velai|kaaryam|வேல|செலவிட)/i.test(n)) return "description";
  return null;
}

// ---- queries -------------------------------------------------------------

function detectQuery(n: string, known: string[]): QueryKind | null {
  const has = (re: RegExp) => re.test(n);
  if (has(/(^|\s)(owes|owe|kodem|koduppom|taravenduma|taravendiyavar|baaki|baki|kodemna|kodupom)(\s|$)/i)) return "owes";
  if (has(/ owes /i) || has(/who.*(owe|pay|money|panam)/i)) return "owes";
  if (has(/(due|complete|finish|mudikka|pending)/i) && has(/(tomorrow|naalai|naalaikku|நாள)/i)) return "due_tomorrow";
  if (has(/(due|complete|finish|mudikka)/i) && has(/(today|inniki|iniki|இன்ற|இன்று)/i)) return "due_today";
  if (has(/(^|\s)(pending|unfinished|incomplete|niluvai|niluvaai|vaakilam)(\s|$)/i)) return "pending";
  const name = findName(n, known);
  if (name && has(/(job|jobs|status|detail|details|show|kaatu|list|what|how much|balance)/i)) return "customer";
  if (has(/(all|show|list|display|kaatu|jobs|my jobs|open)/i)) return "all";
  return null;
}

const PAYMENT = /(^|\s)(paid|payment|pay|advance|vaanginen|vanginen|vaanginaren|vaanguna|vanguna|kuduthaar|kudichaar|kudutharu|kudicharu|kuduthaanga|panam|received|deposit|token money|aadhu|வாஙக|கொட|பணம|பணம்)(\s|$)/i;
const EXTRA = /(^|\s)(also|extra|additional|innum|innuma|kooduthal|kooduthala|mattum|further|plus|one more|and asked)(\s|$)/i;

function hasWorkWords(n: string): boolean {
  return /(repair|fix|install|replace|clean|paint|wiring|wire|geyser|fan|light|tap|leak|block|fitting|motor|switch|pipe|bore|pump|valve|tile|waterproof|velai|seyya|panna|work|job)/i.test(n);
}

/**
 * Interpret one utterance without any network access.
 *
 * @param text     what the microphone heard
 * @param todayIso YYYY-MM-DD, used to resolve "tomorrow" and "by Friday"
 * @param known    customer names already on file, so "Ravi paid 500" resolves
 */
export function interpretLocal(text: string, todayIso: string, known: string[] = []): Interpretation {
  const n = normalize(text);
  const english = n || text.trim();
  if (!n) return build("unclear", { english_text: english });

  const firstWord = n.split(" ")[0] ?? "";
  const yn = NO_WORDS.has(firstWord) && findChange(n) ? "no" : yesNo(n);
  if (yn === "yes") return build("yes", { english_text: english });
  if (yn === "no") {
    const change = findChange(n);
    const amount = findAmount(n);
    return build("no", {
      change_field: change,
      amount: change === "amount" ? amount.amount : null,
      amount_unclear: change === "amount" && amount.unclear,
      english_text: english,
    });
  }

  const query = detectQuery(n, known);
  if (query) {
    const name = query === "customer" ? findName(n, known) : null;
    return build("query", {
      query_kind: query,
      customer_name: name?.name ?? null,
      english_text: english,
    });
  }

  const isPayment = PAYMENT.test(n);
  const isExtra = EXTRA.test(n);

  const name = findName(n, known);
  const amount = findAmount(n);
  const due = findDue(n, todayIso);
  const description = findDescription(n, [name?.matched ?? "", amount.matched ?? ""].filter(Boolean));

  const uncertain: TrackedField[] = [];
  if (name?.weak) uncertain.push("customer_name");
  if (amount.unclear) uncertain.push("amount");

  const intent: Intent = isPayment
    ? "payment"
    : isExtra
      ? "add_work"
      : name || amount.amount !== null || amount.unclear || (description && hasWorkWords(description))
        ? "new_job"
        : "unclear";

  if (intent === "unclear") return build("unclear", { english_text: english });

  return build(intent, {
    customer_name: name?.name ?? null,
    description: intent === "payment" ? null : description,
    amount: amount.amount,
    amount_unclear: amount.unclear,
    due_date: intent === "new_job" ? due : null,
    uncertain_fields: uncertain,
    english_text: english,
  });
}

function build(
  intent: Intent,
  over: {
    customer_name?: string | null;
    description?: string | null;
    amount?: number | null;
    amount_unclear?: boolean;
    due_date?: string | null;
    query_kind?: QueryKind | null;
    change_field?: ChangeField | null;
    uncertain_fields?: TrackedField[];
    english_text: string;
  },
): Interpretation {
  return {
    intent,
    customer_name: over.customer_name ?? null,
    description: over.description ?? null,
    amount: over.amount ?? null,
    amount_unclear: over.amount_unclear ?? false,
    due_date: over.due_date ?? null,
    query_kind: over.query_kind ?? null,
    change_field: over.change_field ?? null,
    uncertain_fields: over.uncertain_fields ?? [],
    english_text: over.english_text,
  };
}
