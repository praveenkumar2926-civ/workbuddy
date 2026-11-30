import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { CheckCircle2, CalendarDays, IndianRupee } from "lucide-react";

import { getSharedJob, type JobDTO } from "@/lib/jobs.functions";
import { isDemoMode } from "@/lib/backend";
import { localGetSharedJob } from "@/lib/jobs.local";
import { formatINR } from "@/lib/money";
import { dueLabel } from "@/lib/flow";

// The page a customer opens from the WhatsApp message or the copied link.
// Read-only by design: it shows the agreement, never the worker's other jobs.
export const Route = createFileRoute("/share/$token")({
  head: () => ({
    meta: [
      { title: "WorkBuddy – Job summary" },
      {
        name: "description",
        content: "A job summary shared from WorkBuddy: the work agreed, the amount agreed, what has been paid and what is left.",
      },
      { property: "og:title", content: "WorkBuddy – Job summary" },
      {
        property: "og:description",
        content: "The work agreed, the amount agreed, what has been paid and what is left.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SharedJobPage,
});

function SharedJobPage() {
  const { token } = Route.useParams();
  const getServer = useServerFn(getSharedJob);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);

  // The offline store lives in this browser only, so the choice has to be made
  // after hydration rather than during the server render.
  useEffect(() => {
    setDemo(isDemoMode());
    setReady(true);
  }, []);

  const valid = token.length >= 8 && token.length <= 64;

  const q = useQuery({
    queryKey: ["shared", token, demo],
    queryFn: () => (demo ? Promise.resolve(localGetSharedJob(token)) : getServer({ data: { token } })),
    enabled: ready && valid,
    retry: false,
  });

  const job: JobDTO | null = q.data ?? null;

  return (
    <div className="min-h-dvh bg-background">
      <main className="mx-auto max-w-xl px-4 py-8">
        <div className="flex items-center gap-2 font-display text-lg font-extrabold">
          <span className="grid size-8 place-items-center rounded-xl bg-primary text-primary-foreground">
            <IndianRupee className="size-4" />
          </span>
          WorkBuddy
        </div>

        {!valid ? (
          <NotFound />
        ) : q.isLoading ? (
          <p className="mt-6 text-sm text-muted-foreground">Opening your job summary…</p>
        ) : q.isError || !job ? (
          <NotFound />
        ) : (
          <section className="mt-4 rounded-2xl border-2 border-border bg-card p-5 shadow-card">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <h1 className="truncate font-display text-2xl font-bold">{job.customer_name}</h1>
              {job.balance <= 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success px-2.5 py-1 text-xs font-semibold text-success-foreground">
                  <CheckCircle2 className="size-3.5" /> Settled
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                  <CalendarDays className="size-3.5" /> {dueLabel(job.due_date, "en")}
                </span>
              )}
            </div>

            <ul className="mt-3 space-y-1 text-sm">
              {job.items.map((it, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <span className="min-w-0 text-muted-foreground">{it.description}</span>
                  <span className="font-medium tabular-nums">{formatINR(it.amount)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-muted p-3 text-center">
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Agreed</div>
                <div className="font-display text-lg font-bold tabular-nums">{formatINR(job.total)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Received</div>
                <div className="font-display text-lg font-bold tabular-nums text-success">{formatINR(job.paid)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Balance</div>
                <div className="font-display text-lg font-bold tabular-nums text-warning">{formatINR(job.balance)}</div>
              </div>
            </div>

            {job.payments.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {job.payments.map((p, i) => `${formatINR(p.amount)}${p.note ? ` (${p.note})` : ""}`).join(" · ")}
              </p>
            )}
          </section>
        )}

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Shared from WorkBuddy — speak it, save it, settle it.
        </p>
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <section className="mt-6 rounded-2xl border-2 border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      This link doesn't open a job summary. Ask the person who sent it to share it again.
    </section>
  );
}
