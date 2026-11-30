import { Mic, IndianRupee, Share2, Link2, CalendarDays, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { JobDTO } from "@/lib/jobs.functions";
import { formatINR } from "@/lib/money";
import { dueLabel, type Lang } from "@/lib/flow";

export function shareText(job: JobDTO, origin: string) {
  const work = job.items.map((i) => `• ${i.description} – ${formatINR(i.amount)}`).join("\n");
  return `WorkBuddy – Job summary for ${job.customer_name}\n${work}\nTotal: ${formatINR(job.total)}\nPaid: ${formatINR(job.paid)}\nBalance: ${formatINR(job.balance)}\nDue: ${dueLabel(job.due_date, "en")}\n${origin}/share/${job.share_token}`;
}

export function JobCard({
  job, lang, onAddWork, onPayment, highlight,
}: {
  job: JobDTO;
  lang: Lang;
  onAddWork?: () => void;
  onPayment?: () => void;
  highlight?: boolean;
}) {
  const pct = job.total > 0 ? Math.min(100, Math.round((job.paid / job.total) * 100)) : 0;
  const paidUp = job.balance <= 0;
  const share = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(shareText(job, window.location.origin))}`;
    window.open(url, "_blank", "noopener");
  };
  const copy = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/share/${job.share_token}`);
    toast.success(lang === "ta" ? "இணைப்பு நகலெடுக்கப்பட்டது" : "Link copied");
  };
  return (
    <article
      data-testid="job-card"
      className={`rounded-2xl border-2 bg-card p-4 shadow-card ${highlight ? "border-primary" : "border-border"}`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <h3 className="truncate font-display text-xl font-bold">{job.customer_name}</h3>
        {paidUp ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success px-2.5 py-1 text-xs font-semibold text-success-foreground">
            <CheckCircle2 className="size-3.5" /> {lang === "ta" ? "முழு பணம்" : "Paid"}
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
            <CalendarDays className="size-3.5" /> {dueLabel(job.due_date, lang)}
          </span>
        )}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {job.items.map((it, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <span className="min-w-0 text-muted-foreground">{it.description}</span>
            <span className="font-medium tabular-nums">{formatINR(it.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-muted p-2 text-center">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{lang === "ta" ? "மொத்தம்" : "Agreed"}</div>
          <div className="font-display text-lg font-bold tabular-nums">{formatINR(job.total)}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{lang === "ta" ? "வந்தது" : "Received"}</div>
          <div className="font-display text-lg font-bold tabular-nums text-success">{formatINR(job.paid)}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{lang === "ta" ? "மீதி" : "Balance"}</div>
          <div className="font-display text-lg font-bold tabular-nums text-warning">{formatINR(job.balance)}</div>
        </div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-success transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {onAddWork && (
          <Button variant="outline" className="col-span-2 h-11" onClick={onAddWork}>
            <Mic /> {lang === "ta" ? "வேலை சேர்" : "Add work"}
          </Button>
        )}
        {onPayment && (
          <Button variant="outline" className="col-span-2 h-11" onClick={onPayment} disabled={paidUp}>
            <IndianRupee /> {lang === "ta" ? "பணம்" : "Payment"}
          </Button>
        )}
        <Button variant="secondary" className="col-span-3 h-11" onClick={share}>
          <Share2 /> WhatsApp
        </Button>
        <Button variant="secondary" className="h-11" onClick={copy} aria-label="Copy share link">
          <Link2 />
        </Button>
      </div>
    </article>
  );
}
