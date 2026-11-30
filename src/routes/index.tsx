import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Loader2, Volume2, Keyboard, RotateCcw, X, Check, Wrench, AlertTriangle, Send, Square, Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { JobCard } from "@/components/workbuddy/JobCard";
import { useVoice, type MicStatus } from "@/hooks/use-voice";
import { listJobs, createJob, addWork, addPayment, type JobDTO } from "@/lib/jobs.functions";
import { interpretSpeech, type Interpretation } from "@/lib/voice.functions";
import { isDemoMode } from "@/lib/backend";
import { localAddPayment, localAddWork, localCreateJob, localListJobs, seedDemoJobs } from "@/lib/jobs.local";
import { interpretLocal } from "@/lib/interpret.local";
import { formatINR, isValidAmount } from "@/lib/money";
import { voiceConfirmation } from "@/lib/voice-confirmation";
import {
  askFor, dueLabel, findJobsByName, newPending, nextMissing, readback, runQuery, t, todayContext,
  type Field, type Lang, type Pending, type PendingType, type QueryKind,
} from "@/lib/flow";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "WorkBuddy – Speak It. Save It. Settle It." },
      { name: "description", content: "Voice-first job and payment book for electricians, plumbers and local service workers. Tamil and English." },
      { property: "og:title", content: "WorkBuddy – Speak It. Save It. Settle It." },
      { property: "og:description", content: "Speak your jobs, extra work and payments. WorkBuddy keeps the accounts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

interface LogLine { who: "you" | "buddy"; text: string }
interface Saved { pending: Pending | null; offerPayFor: string | null; lastFailedText: string | null }
const STORE = "wb-state-v1";

function Index() {
  const qc = useQueryClient();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [pending, setPending] = useState<Pending | null>(null);
  const [offerPayFor, setOfferPayFor] = useState<string | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [heard, setHeard] = useState<string>("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const [lowConfidence, setLowConfidence] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState<{ title: string; list: JobDTO[] } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [handsFree, setHandsFree] = useState(true);
  const handsFreeRef = useRef(true);
  const sessionActive = useRef(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  handsFreeRef.current = handsFree;

  const listServer = useServerFn(listJobs);
  const createServer = useServerFn(createJob);
  const workServer = useServerFn(addWork);
  const payServer = useServerFn(addPayment);
  const interpretServer = useServerFn(interpretSpeech);

  // With no backend keys configured the app runs entirely on the device: jobs in
  // localStorage and the rule-based interpreter. Both paths return identical
  // shapes, so everything below is unaware of which one answered.
  const [demo, setDemo] = useState(false);
  const namesRef = useRef<string[]>([]);

  const listFn = useCallback(
    (arg: { data: { deviceId: string } }) =>
      demo ? Promise.resolve(localListJobs(arg.data.deviceId)) : listServer(arg),
    [demo, listServer],
  );

  const createFn = useCallback(
    (arg: {
      data: { deviceId: string; customer_name: string; description: string; amount: number; due_date: string | null };
    }) => (demo ? Promise.resolve(localCreateJob(arg.data)) : createServer(arg)),
    [demo, createServer],
  );

  const workFn = useCallback(
    (arg: { data: { deviceId: string; jobId: string; description: string; amount: number } }) =>
      demo ? Promise.resolve(localAddWork(arg.data)) : workServer(arg),
    [demo, workServer],
  );

  const payFn = useCallback(
    (arg: { data: { deviceId: string; jobId: string; amount: number; note: string } }) =>
      demo ? Promise.resolve(localAddPayment(arg.data)) : payServer(arg),
    [demo, payServer],
  );

  const interpretFn = useCallback(
    (arg: { data: { text: string; today: string; context: string } }) =>
      demo
        ? Promise.resolve({
            ok: true as const,
            result: interpretLocal(arg.data.text, arg.data.today, namesRef.current),
          })
        : interpretServer(arg),
    [demo, interpretServer],
  );

  // Device identity + restore unsaved conversation (network interruptions)
  useEffect(() => {
    let id = localStorage.getItem("wb-device");
    if (!id) {
      id = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().slice(0, 8);
      localStorage.setItem("wb-device", id);
    }
    setDeviceId(id);
    setDemo(isDemoMode());
    setHandsFree(localStorage.getItem("wb-hands-free") !== "off");
    const l = localStorage.getItem("wb-lang");
    if (l === "ta" || l === "en") setLang(l);
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw) as Saved;
        setPending(s.pending);
        setOfferPayFor(s.offerPayFor);
        setLastFailedText(s.lastFailedText);
      }
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    if (!deviceId) return;
    const s: Saved = { pending, offerPayFor, lastFailedText };
    localStorage.setItem(STORE, JSON.stringify(s));
  }, [pending, offerPayFor, lastFailedText, deviceId]);
  useEffect(() => {
    if (deviceId) localStorage.setItem("wb-lang", lang);
  }, [lang, deviceId]);
  useEffect(() => {
    if (deviceId) localStorage.setItem("wb-hands-free", handsFree ? "on" : "off");
  }, [handsFree, deviceId]);

  const jobsQ = useQuery({
    queryKey: ["jobs", deviceId],
    queryFn: () => listFn({ data: { deviceId: deviceId ?? "" } }),
    enabled: !!deviceId,
  });
  const jobs = useMemo(() => jobsQ.data ?? [], [jobsQ.data]);
  const jobsRef = useRef<JobDTO[]>(jobs);
  jobsRef.current = jobs;

  // Names already on file, so "Ravi paid 500" resolves to the right job.
  useEffect(() => {
    namesRef.current = jobs.map((j) => j.customer_name);
  }, [jobs]);

  const upsertJob = (job: JobDTO) => {
    qc.setQueryData<JobDTO[]>(["jobs", deviceId], (old) => {
      const rest = (old ?? []).filter((j) => j.id !== job.id);
      return [job, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
    });
    setHighlight(job.id);
  };

  // ---- voice plumbing ----
  const handleRef = useRef<(text: string) => void>(() => {});
  const voice = useVoice(
    lang,
    (text, confidence) => {
      if (confidence > 0 && confidence < 0.3) {
        setHeard(text);
        setLowConfidence(text);
        sayRef.current(t(lang, "not_heard"), true);
        return;
      }
      handleRef.current(text);
    },
    () => {
      sessionActive.current = false;
      sayRef.current(t(lang, "not_heard"), false);
    },
  );

  const say = useCallback(
    (text: string, listenAfter: boolean) => {
      setLog((l) => [...l, { who: "buddy", text }]);
      voice.speak(text, () => {
        if (sessionActive.current && handsFreeRef.current && voice.supported && (listenAfter || !busyRef.current)) voice.listen();
      });
    },
    [voice],
  );
  const sayRef = useRef(say);
  sayRef.current = say;

  // ---- conversation engine ----
  const resolveJob = (type: PendingType, name: string) => {
    const matches = findJobsByName(jobsRef.current, name);
    if (type === "payment") return matches.find((j) => j.balance > 0) ?? matches[0];
    return matches[0];
  };

  const merge = (p: Pending, r: Interpretation) => {
    const next: Pending = { ...p, uncertain: [...p.uncertain] };
    let changed = false;
    let noJobName: string | null = null;
    if (r.customer_name) {
      if (p.type === "new_job") {
        next.customer_name = r.customer_name;
        changed = true;
      } else {
        const job = resolveJob(p.type, r.customer_name);
        if (job) {
          next.jobId = job.id;
          next.customer_name = job.customer_name;
          changed = true;
        } else noJobName = r.customer_name;
      }
    }
    if (r.description && p.type !== "payment") {
      next.description = r.description;
      changed = true;
    }
    if (r.amount_unclear) {
      next.amount = null;
    } else if (r.amount !== null && isValidAmount(r.amount)) {
      next.amount = r.amount;
      changed = true;
    }
    if (r.due_date && p.type === "new_job") {
      next.due_date = r.due_date;
      next.dueSkipped = false;
      changed = true;
    }
    for (const f of r.uncertain_fields) {
      if (!next.uncertain.includes(f as Field)) next.uncertain.push(f as Field);
    }
    return { next, changed, noJobName, amountUnclear: r.amount_unclear };
  };

  const proceed = (p: Pending, opts: { amountUnclear?: boolean; noJobName?: string | null; retry?: boolean } = {}) => {
    if (opts.noJobName && !p.jobId) {
      setPending({ ...p, asking: "customer_name", confirming: false });
      say(t(lang, "no_job", { name: opts.noJobName }), true);
      return;
    }
    const missing = nextMissing(p);
    if (missing) {
      setPending({ ...p, asking: missing, confirming: false });
      let text = askFor(p, missing, lang);
      if (missing === "amount" && opts.amountUnclear) text = t(lang, "amount_unclear");
      else if (opts.retry) text = t(lang, "not_heard") + " " + text;
      say(text, true);
      return;
    }
    const job = p.jobId ? jobsRef.current.find((j) => j.id === p.jobId) : undefined;
    if (p.type === "payment" && job) {
      if (job.balance <= 0) {
        setPending(null);
        say(t(lang, "already_paid", { name: job.customer_name }), false);
        return;
      }
      if ((p.amount ?? 0) > job.balance) {
        setPending({ ...p, amount: null, asking: "amount", confirming: false });
        say(t(lang, "too_much", { bal: job.balance }), true);
        return;
      }
    }
    setPending({ ...p, asking: null, confirming: true });
    say(readback(p, job, lang), true);
  };

  const commit = async (p: Pending) => {
    if (!deviceId) return;
    setBusy(true);
    setSaveFailed(false);
    try {
      if (p.type === "new_job") {
        const job = await createFn({
          data: { deviceId, customer_name: p.customer_name ?? "", description: p.description ?? "", amount: p.amount ?? 0, due_date: p.due_date },
        });
        upsertJob(job);
        setPending(null);
        setOfferPayFor(job.id);
        say(t(lang, "saved_job"), true);
      } else if (p.type === "add_work" && p.jobId) {
        const job = await workFn({ data: { deviceId, jobId: p.jobId, description: p.description ?? "", amount: p.amount ?? 0 } });
        upsertJob(job);
        setPending(null);
        say(t(lang, "saved_work", { total: job.total }), false);
      } else if (p.type === "payment" && p.jobId) {
        const job = await payFn({ data: { deviceId, jobId: p.jobId, amount: p.amount ?? 0, note: job0Note(p) } });
        upsertJob(job);
        setPending(null);
        say(job.balance > 0 ? t(lang, "saved_pay", { bal: job.balance }) : t(lang, "fully_paid"), false);
      }
    } catch (e) {
      console.error(e);
      sessionActive.current = false;
      setSaveFailed(true);
      say(t(lang, "save_failed"), false);
    } finally {
      setBusy(false);
    }
  };
  const job0Note = (p: Pending) => (jobsRef.current.find((j) => j.id === p.jobId)?.paid ? "payment" : "advance");

  const doQuery = (kind: QueryKind, customer: string | null) => {
    const { list, say: text } = runQuery(jobsRef.current, kind, lang, customer);
    const titles: Record<QueryKind, [string, string]> = {
      pending: ["Pending jobs", "நிலுவை வேலைகள்"],
      owes: ["Who owes me money", "பணம் தர வேண்டியவர்கள்"],
      due_today: ["Due today", "இன்று முடிக்க"],
      due_tomorrow: ["Due tomorrow", "நாளை முடிக்க"],
      customer: [customer ?? "Customer", customer ?? "வாடிக்கையாளர்"],
      all: ["All jobs", "எல்லா வேலைகள்"],
    };
    setQuery({ title: titles[kind][lang === "ta" ? 1 : 0], list });
    say(text, false);
  };

  const process = (r: Interpretation) => {
    const p = pending;
    if (p && p.confirming) {
      const m = merge(p, r);
      if (r.intent === "yes" && !m.changed && !r.change_field) {
        void commit(p);
        return;
      }
      if (m.amountUnclear) return proceed(m.next, { amountUnclear: true });
      if (m.changed || m.noJobName) return proceed(m.next, { noJobName: m.noJobName });
      if (r.change_field) {
        const n = { ...m.next, [r.change_field]: null } as Pending;
        return proceed(n);
      }
      if (r.intent === "no") {
        setPending(null);
        return say(t(lang, "cancelled"), false);
      }
      return say(t(lang, "say_yes"), true);
    }
    if (p) {
      const m = merge(p, r);
      if (p.asking === "due_date" && !m.next.due_date && r.intent === "no") m.next.dueSkipped = true;
      if (r.intent === "no" && !m.changed && p.asking !== "due_date") {
        setPending(null);
        return say(t(lang, "cancelled"), false);
      }
      const stillMissing = p.asking ? m.next[p.asking] === null && !(p.asking === "due_date" && m.next.dueSkipped) : false;
      return proceed(m.next, {
        amountUnclear: m.amountUnclear,
        noJobName: m.noJobName,
        retry: stillMissing && !m.changed && !m.amountUnclear && !m.noJobName,
      });
    }
    if (offerPayFor) {
      const job = jobsRef.current.find((j) => j.id === offerPayFor);
      setOfferPayFor(null);
      if (job && (r.amount !== null || r.intent === "yes" || r.intent === "payment" || r.amount_unclear)) {
        const np = { ...newPending("payment", job.id), customer_name: job.customer_name };
        const m = merge(np, { ...r, customer_name: null });
        return proceed(m.next, { amountUnclear: m.amountUnclear });
      }
      if (r.intent === "no") return say(t(lang, "no_payment"), false);
    }
    switch (r.intent) {
      case "new_job":
      case "add_work":
      case "payment":
      case "answer": {
        const type: PendingType = r.intent === "answer" ? "new_job" : r.intent;
        const m = merge(newPending(type), r);
        return proceed(m.next, { amountUnclear: m.amountUnclear, noJobName: m.noJobName });
      }
      case "query":
        return doQuery(r.query_kind ?? "all", r.customer_name);
      default:
        return say(t(lang, "not_heard"), true);
    }
  };

  const contextString = () => {
    const parts: string[] = [];
    if (pending) {
      parts.push(`Current task: ${pending.type}. Known: ${JSON.stringify({ customer: pending.customer_name, description: pending.description, amount: pending.amount, due: pending.due_date })}.`);
      if (pending.confirming) parts.push("Assistant just read back the details and asked 'Should I save this?'. Expect yes, no, or a correction.");
      else if (pending.asking) parts.push(`Assistant just asked for: ${pending.asking}. A bare value is the answer (intent=answer).`);
    } else if (offerPayFor) {
      parts.push("Assistant just asked 'Have you received any payment?' for the job just saved. A reply with an amount is a payment.");
    } else parts.push("No task in progress.");
    const names = Array.from(new Set(jobsRef.current.map((j) => j.customer_name))).slice(0, 40);
    if (names.length) parts.push(`Existing customers: ${names.join(", ")}.`);
    return parts.join(" ");
  };

  const handle = async (text: string) => {
    if (!text.trim() || busyRef.current) return;
    voice.stop();
    setHeard(text);
    setLowConfidence(null);
    setLog((l) => [...l, { who: "you", text }]);
    const confirmation = voiceConfirmation(text);
    if (confirmation && (pending?.confirming || pending?.asking === "due_date" || offerPayFor)) {
      process({ intent: confirmation, customer_name: null, description: null, amount: null, amount_unclear: false, due_date: null, query_kind: null, change_field: null, uncertain_fields: [], english_text: text });
      return;
    }
    setBusy(true);
    voice.setStatus("thinking");
    try {
      const res = await interpretFn({ data: { text, today: todayContext(), context: contextString() } });
      if (!res.ok) throw new Error(res.error);
      setLastFailedText(null);
      voice.setStatus("idle");
      process(res.result);
    } catch {
      voice.setStatus("idle");
      sessionActive.current = false;
      setLastFailedText(text);
      say(t(lang, "ai_failed"), false);
    } finally {
      setBusy(false);
    }
  };
  handleRef.current = (text) => void handle(text);

  const micPress = () => {
    if (busy) return;
    if (voice.status === "listening") {
      sessionActive.current = false;
      return voice.stop();
    }
    if (!voice.supported) return setTyping(true);
    sessionActive.current = true;
    if (handsFree && log.length === 0 && !pending) return say(t(lang, "welcome"), true);
    voice.listen();
  };

  const startFor = (type: PendingType, job: JobDTO) => {
    sessionActive.current = true;
    setQuery(null);
    setOfferPayFor(null);
    const p = { ...newPending(type, job.id), customer_name: job.customer_name };
    proceed(p);
  };

  const cancelPending = () => {
    sessionActive.current = false;
    voice.stop();
    setPending(null);
    setSaveFailed(false);
    say(t(lang, "cancelled"), false);
  };

  const lastBuddy = [...log].reverse().find((l) => l.who === "buddy")?.text ?? t(lang, "welcome");
  const pendingJob = pending?.jobId ? jobs.find((j) => j.id === pending.jobId) : undefined;
  const toCollect = jobs.reduce((s, j) => s + Math.max(0, j.balance), 0);
  const shown = jobs.filter((j) => (filter === "all" ? true : filter === "unpaid" ? j.balance > 0 : j.balance <= 0));
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);

  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Wrench className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate font-display text-lg font-extrabold leading-none">WorkBuddy</div>
              <div className="truncate text-xs text-muted-foreground">Speak It. Save It. Settle It.</div>
            </div>
          </div>
          <div className="flex shrink-0 rounded-full border-2 border-foreground p-0.5" role="group" aria-label="Language">
            {(["en", "ta"] as const).map((l) => (
              <Button variant="ghost"
                key={l}
                onClick={() => { sessionActive.current = false; voice.stop(); setLang(l); }}
                className={`rounded-full px-3 py-1 text-sm font-bold ${lang === l ? "bg-foreground text-background" : ""}`}
              >
                {l === "en" ? "EN" : "தமிழ்"}
              </Button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4">
        {/* Voice panel */}
        <section className="mt-4 border-b border-border bg-ink p-5 text-ink-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusPill status={busy && voice.status !== "speaking" ? "thinking" : voice.status} lang={lang} />
              {demo && (
                <span className="rounded-full bg-ink-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-foreground/80">
                  {L("Offline demo", "ஒனிலைன் மாதிரி")}
                </span>
              )}
            </div>
            <Button variant="ghost" size="sm" role="switch" aria-checked={handsFree} aria-label="Hands-free follow-ups"
              className="bg-ink-soft text-ink-foreground hover:bg-ink-soft/80"
              onClick={() => { sessionActive.current = false; voice.stop(); setHandsFree((v) => !v); }}>
              <Headphones /> {L("Hands-free", "கைகள் இல்லாமல்")} · {handsFree ? L("On", "ஆன்") : L("Off", "ஆஃப்")}
            </Button>
          </div>
          <p className="mt-3 min-h-14 font-display text-xl font-semibold leading-snug" aria-live="polite">
            {lastBuddy}
          </p>
          {(voice.interim || heard) && (
            <div className="mt-3 rounded-xl bg-ink-soft px-3 py-2 text-sm">
              <span className="text-ink-muted">{L("I heard:", "கேட்டது:")} </span>
              <span className="font-medium">“{voice.interim || heard}”</span>
            </div>
          )}
          {lowConfidence && (
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void handle(lowConfidence)}>
                {L("Use this text", "இதையே பயன்படுத்து")}
              </Button>
            </div>
          )}

          <div className="mt-5 flex flex-col items-center gap-3">
            <Button
              onClick={micPress}
              disabled={busy}
              aria-label={voice.status === "listening" ? "Stop listening" : "Start speaking"}
              className={`relative grid size-28 shrink-0 place-items-center rounded-full bg-primary p-0 text-primary-foreground shadow-glow transition-transform active:scale-95 [&_svg]:size-12 ${voice.status === "listening" ? "mic-pulse" : ""}`}
            >
              {busy ? <Loader2 className="size-12 animate-spin" /> : voice.status === "blocked" ? <MicOff className="size-12" /> : <Mic className="size-12" />}
            </Button>
            <div className={`voice-wave flex h-7 items-center justify-center gap-1 ${voice.status === "listening" ? "is-listening" : ""}`} aria-hidden="true">
              {Array.from({ length: 13 }, (_, i) => <span key={i} className="w-1 rounded-full bg-primary" />)}
            </div>
            <div className="text-sm text-ink-muted">
              {voice.status === "listening" ? L("Listening… tap to stop", "கேட்கிறேன்… நிறுத்த தட்டவும்") : L("Tap and speak", "தட்டி பேசுங்கள்")}
            </div>
            {!voice.supported && deviceId && (
              <p className="text-center text-xs text-ink-muted">
                {L("Voice input isn't available in this browser. Use Chrome, or type below.", "இந்த உலாவியில் குரல் இல்லை. Chrome பயன்படுத்தவும் அல்லது கீழே தட்டச்சு செய்யவும்.")}
              </p>
            )}
            {voice.status === "blocked" && (
              <p className="text-center text-xs text-warning">{L("Microphone permission is blocked. Allow it in browser settings.", "மைக் அனுமதி இல்லை. உலாவி அமைப்பில் அனுமதிக்கவும்.")}</p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => { sessionActive.current = false; voice.stop(); setTyping((v) => !v); }} className="bg-ink-soft text-ink-foreground">
              <Keyboard className="size-3.5" /> {L("Type instead", "தட்டச்சு")}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => { sessionActive.current = false; say(lastBuddy, false); }} className="bg-ink-soft text-ink-foreground">
              <Volume2 className="size-3.5" /> {L("Repeat", "மீண்டும் கேள்")}
            </Button>
            {(voice.status === "speaking" || voice.status === "listening") && (
              <Button variant="ghost" size="sm" className="bg-ink-soft text-ink-foreground" onClick={() => { sessionActive.current = false; voice.stop(); }}>
                <Square /> {L("Stop", "நிறுத்து")}
              </Button>
            )}
            {lastFailedText && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handle(lastFailedText)} className="bg-warning text-warning-foreground">
                <RotateCcw className="size-3.5" /> {L("Retry", "மீண்டும் முயற்சி")}
              </Button>
            )}
          </div>
          {typing && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = typed;
                setTyped("");
                void handle(v);
              }}
            >
              <Input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={L("e.g. Repair two ceiling fans for Ravi, 800 rupees", "எ.கா. ரவிக்கு இரண்டு fan repair, 800 ரூபாய்")}
                aria-label="Type what you want to say"
                className="h-11 bg-background text-foreground"
              />
              <Button type="submit" className="h-11" disabled={busy || !typed.trim()} aria-label="Send">
                <Send />
              </Button>
            </form>
          )}
        </section>

        {/* Draft being built */}
        {pending && (
          <DraftCard
            p={pending}
            job={pendingJob}
            lang={lang}
            busy={busy}
            saveFailed={saveFailed}
            onChange={(np) => setPending(np)}
            onConfirm={() => (pending.confirming ? void commit(pending) : proceed(pending))}
            onCancel={cancelPending}
          />
        )}

        {/* Quick voice queries */}
        <section className="mt-5">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">{L("Ask WorkBuddy", "கேளுங்கள்")}</h2>
          <div className="grid grid-cols-3 gap-2">
            {([
              ["pending", L("My pending jobs", "நிலுவை வேலைகள்")],
              ["owes", L("Who owes me?", "யார் பணம் தர வேண்டும்?")],
              ["due_tomorrow", L("Due tomorrow", "நாளை முடிக்க")],
            ] as const).map(([k, label]) => (
              <button key={k} onClick={() => doQuery(k, null)} className="rounded-2xl border-2 border-border bg-card px-2 py-3 text-sm font-semibold leading-tight hover:border-primary">
                {label}
              </button>
            ))}
          </div>
        </section>

        {query && (
          <section className="mt-5" data-testid="query-results">
            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center">
              <h2 className="truncate font-display text-xl font-bold">{query.title} · {query.list.length}</h2>
              <Button variant="ghost" size="sm" onClick={() => setQuery(null)}><X /> {L("Close", "மூடு")}</Button>
            </div>
            <div className="space-y-3">
              {query.list.length === 0 && <p className="text-sm text-muted-foreground">{t(lang, "none_found")}</p>}
              {query.list.map((j) => (
                <JobCard key={j.id} job={j} lang={lang} onAddWork={() => startFor("add_work", j)} onPayment={() => startFor("payment", j)} />
              ))}
            </div>
          </section>
        )}

        {/* Dashboard */}
        <section className="mt-6">
          <div className="grid grid-cols-3 gap-2">
            <Stat label={L("Jobs", "வேலைகள்")} value={String(jobs.length)} />
            <Stat label={L("To collect", "வர வேண்டியது")} value={formatINR(toCollect)} tone="warning" />
            <Stat label={L("Received", "வந்தது")} value={formatINR(jobs.reduce((s, j) => s + j.paid, 0))} tone="success" />
          </div>
          <div className="mt-4 flex gap-2">
            {(["all", "unpaid", "paid"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${filter === f ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>
                {f === "all" ? L("All", "எல்லாம்") : f === "unpaid" ? L("Unpaid", "பாக்கி") : L("Paid", "முடிந்தது")}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            {jobsQ.isLoading && <p className="text-sm text-muted-foreground">{L("Loading jobs…", "ஏற்றுகிறது…")}</p>}
            {jobsQ.isError && (
              <div className="flex items-center gap-2 rounded-xl bg-muted p-3 text-sm">
                <AlertTriangle className="size-4 text-warning" /> {L("Couldn't load jobs.", "வேலைகளை ஏற்ற முடியவில்லை.")}
                <Button size="sm" variant="outline" onClick={() => void jobsQ.refetch()}>{L("Retry", "மீண்டும்")}</Button>
              </div>
            )}
            {!jobsQ.isLoading && shown.length === 0 && !jobsQ.isError && (
              <div className="rounded-2xl border-2 border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {L("No jobs yet. Tap the mic and say: “Repair two ceiling fans for Ravi, labour 800 rupees.”", "இன்னும் வேலை இல்லை. மைக்கை தட்டி சொல்லுங்கள்: “ரவிக்கு இரண்டு fan repair, கூலி 800 ரூபாய்.”")}
                {demo && (
                  <div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => {
                        if (!deviceId) return;
                        seedDemoJobs(deviceId);
                        void jobsQ.refetch();
                      }}
                    >
                      {L("Load example jobs", "உதாரண வேலைகளை ஏற்து")}
                    </Button>
                  </div>
                )}
              </div>
            )}
            {shown.map((j) => (
              <JobCard key={j.id} job={j} lang={lang} highlight={highlight === j.id} onAddWork={() => startFor("add_work", j)} onPayment={() => startFor("payment", j)} />
            ))}
          </div>
        </section>

        {log.length > 0 && (
          <details className="mt-6 rounded-2xl bg-muted p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{L("Conversation", "உரையாடல்")} ({log.length})</summary>
            <ul className="mt-2 space-y-1.5">
              {log.map((l, i) => (
                <li key={i} className={l.who === "you" ? "text-right" : ""}>
                  <span className={`inline-block rounded-xl px-3 py-1.5 ${l.who === "you" ? "bg-primary text-primary-foreground" : "bg-card"}`}>{l.text}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warning" | "success" }) {
  return (
    <div className="rounded-2xl bg-card p-3 shadow-card">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`truncate font-display text-xl font-extrabold tabular-nums ${tone === "warning" ? "text-warning" : tone === "success" ? "text-success" : ""}`}>{value}</div>
    </div>
  );
}

function StatusPill({ status, lang }: { status: MicStatus; lang: Lang }) {
  const map: Record<MicStatus, [string, string, string]> = {
    idle: ["Ready", "தயார்", "bg-ink-soft"],
    listening: ["Listening", "கேட்கிறேன்", "bg-destructive text-destructive-foreground"],
    thinking: ["Understanding…", "புரிந்துகொள்கிறேன்…", "bg-ink-soft"],
    speaking: ["Speaking", "பேசுகிறேன்", "bg-primary text-primary-foreground"],
    noisy: ["Too noisy / unclear – move closer", "சத்தம் அதிகம் – அருகில் வாருங்கள்", "bg-warning text-warning-foreground"],
    blocked: ["Mic blocked", "மைக் தடை", "bg-warning text-warning-foreground"],
  };
  const [en, ta, cls] = map[status];
  return (
    <span data-testid="mic-status" className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${cls}`}>
      <span className={`size-2 rounded-full bg-current ${status === "listening" ? "animate-pulse" : ""}`} />
      {lang === "ta" ? ta : en}
    </span>
  );
}

function DraftCard({
  p, job, lang, busy, saveFailed, onChange, onConfirm, onCancel,
}: {
  p: Pending;
  job: JobDTO | undefined;
  lang: Lang;
  busy: boolean;
  saveFailed: boolean;
  onChange: (p: Pending) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const title =
    p.type === "new_job" ? L("New job", "புதிய வேலை") : p.type === "add_work" ? L("Extra work", "கூடுதல் வேலை") : L("Payment", "பணம்");
  const fields: { f: Field; label: string }[] = [
    { f: "customer_name", label: L("Customer", "வாடிக்கையாளர்") },
    ...(p.type !== "payment" ? [{ f: "description" as Field, label: L("Work", "வேலை") }] : []),
    { f: "amount", label: p.type === "payment" ? L("Amount paid ₹", "கொடுத்த தொகை ₹") : L("Labour charge ₹", "கூலி ₹") },
    ...(p.type === "new_job" ? [{ f: "due_date" as Field, label: L("Due", "முடிக்க") }] : []),
  ];
  const preview =
    job && p.amount !== null
      ? p.type === "add_work"
        ? `${L("New total", "புதிய மொத்தம்")}: ${formatINR(job.total + p.amount)}`
        : p.type === "payment"
          ? `${L("Balance after", "பிறகு மீதி")}: ${formatINR(job.balance - p.amount)}`
          : null
      : null;
  return (
    <section data-testid="draft-card" className="mt-4 rounded-3xl border-2 border-primary bg-card p-4 shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
        <h2 className="font-display text-lg font-bold">{title}{p.confirming ? ` · ${L("check & confirm", "சரிபார்க்கவும்")}` : ""}</h2>
        <span className="text-xs font-semibold text-muted-foreground">{L("Not saved yet", "இன்னும் சேமிக்கவில்லை")}</span>
      </div>
      <div className="mt-3 space-y-2">
        {fields.map(({ f, label }) => {
          const v = p[f];
          const asking = p.asking === f;
          const unsure = p.uncertain.includes(f);
          const locked = f === "customer_name" && p.type !== "new_job" && !!p.jobId;
          return (
            <label key={f} className={`grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 rounded-xl px-2 py-1 ${asking ? "bg-accent" : ""}`}>
              <span className="text-sm font-semibold text-muted-foreground">
                {label}
                {unsure && <span className="ml-1 rounded bg-warning px-1 text-[10px] text-warning-foreground">{L("check", "சரிபார்")}</span>}
              </span>
              {f === "due_date" ? (
                <Input type="date" value={(v as string | null) ?? ""} onChange={(e) => onChange({ ...p, due_date: e.target.value || null, confirming: false })} className="h-10" />
              ) : f === "amount" ? (
                <Input inputMode="numeric" value={v === null ? "" : String(v)} placeholder={asking ? L("Say the amount", "தொகை சொல்லுங்கள்") : ""}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/[^\d]/g, ""));
                    onChange({ ...p, amount: isValidAmount(n) ? n : null, confirming: false });
                  }} className="h-10" />
              ) : (
                <Input value={(v as string | null) ?? ""} disabled={locked} placeholder={asking ? L("Waiting for your answer…", "உங்கள் பதிலுக்காக…") : ""}
                  onChange={(e) => onChange({ ...p, [f]: e.target.value || null, confirming: false, uncertain: p.uncertain.filter((x) => x !== f) })} className="h-10" />
              )}
            </label>
          );
        })}
      </div>
      {p.type === "new_job" && p.due_date && <p className="mt-1 px-2 text-xs text-muted-foreground">{dueLabel(p.due_date, lang)}</p>}
      {preview && <p className="mt-2 px-2 font-display font-bold">{preview}</p>}
      {saveFailed && (
        <p className="mt-2 flex items-center gap-2 rounded-xl bg-warning px-3 py-2 text-sm font-semibold text-warning-foreground">
          <AlertTriangle className="size-4" /> {L("Not saved – network problem. Details kept on this phone.", "சேமிக்கவில்லை – நெட்வொர்க் பிரச்சனை. விவரங்கள் இந்த போனில் உள்ளன.")}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12 text-base" onClick={onCancel}><X /> {L("Cancel", "ரத்து")}</Button>
        <Button className="h-12 text-base" onClick={onConfirm} disabled={busy}>
          {saveFailed ? <RotateCcw /> : <Check />}
          {saveFailed ? L("Retry save", "மீண்டும் சேமி") : p.confirming ? L("Yes, save it", "ஆமாம், சேமி") : L("Continue", "தொடர்")}
        </Button>
      </div>
    </section>
  );
}
