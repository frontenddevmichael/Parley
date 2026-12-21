import { useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Skeleton } from "@/components/ui/Skeleton";
import { Card } from "@/components/ui/Card";

function formatDay(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function formatRate(rate: number | null): string {
  if (rate === null) return "—";
  return `${Math.round(rate * 100)}%`;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
      <span className="text-[12px] text-[var(--text-3)]">{label}</span>
      <span className="tabular text-[28px] font-light leading-8 tracking-[-0.02em]">{value}</span>
    </div>
  );
}

export function Report() {
  const { token } = useParams();
  const report = useQuery(api.agency.clientReport, token ? { token } : "skip");

  if (report === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
        <div className="flex w-full max-w-[640px] flex-col gap-4">
          <Skeleton className="h-16 w-full" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-56 w-full" />
        </div>
      </div>
    );
  }

  if (report === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
        <Card className="w-full max-w-[380px] p-6 text-center">
          <h1 className="text-[18px] font-semibold leading-6 tracking-[-0.015em]">
            This report link is not valid
          </h1>
          <p className="mt-2 text-[13px] leading-5 text-[var(--text-2)]">
            The link may have expired or been replaced. Ask the business for a new link.
          </p>
        </Card>
      </div>
    );
  }

  const brandName = report.branding?.name ?? report.businessName;
  const accent = report.branding?.accent ?? "#0E8F63";
  const periodLabel =
    report.period.from === report.period.to
      ? formatDay(report.period.to)
      : `${formatDay(report.period.from)} – ${formatDay(report.period.to)}`;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-8 sm:px-6 sm:py-12">
      <main className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {report.branding?.logoUrl ? (
              <img
                src={report.branding.logoUrl}
                alt=""
                className="h-11 w-11 rounded-[var(--r-md)] object-cover"
              />
            ) : (
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--r-md)] text-[16px] font-semibold text-white"
                style={{ background: accent }}
                aria-hidden="true"
              >
                {brandName.trim().charAt(0).toUpperCase() || "P"}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-5">{brandName}</p>
              <p className="text-[12px] text-[var(--text-3)]">Client report</p>
            </div>
          </div>
          <p className="text-[12px] text-[var(--text-2)]">
            Last {report.period.days} days · {periodLabel}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Conversations" value={report.stats.conversations} />
          <Stat label="Resolved by bot" value={report.stats.resolvedByBot} />
          <Stat label="Handed off" value={report.stats.handedOff} />
          <Stat label="Resolution rate" value={formatRate(report.stats.resolutionRate)} />
        </div>

        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-[16px] font-semibold leading-6">Top questions</h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-2)]">
              What customers asked most in this period.
            </p>
          </div>
          <div className="overflow-hidden rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">
            {report.topQuestions.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-[var(--text-2)]">
                No customer questions in this period.
              </p>
            ) : (
              <ol className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {report.topQuestions.map((item, index) => (
                  <li
                    key={`${item.question}-${index}`}
                    className="flex items-start gap-3 px-5 py-3.5"
                  >
                    <span className="tabular w-5 shrink-0 pt-0.5 text-[12px] text-[var(--text-3)]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-[14px] leading-5 text-[var(--text-1)]">
                      {item.question}
                    </span>
                    <span className="tabular shrink-0 text-[12px] text-[var(--text-2)]">
                      {item.count} {item.count === 1 ? "ask" : "asks"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        <footer className="pt-2 text-center text-[12px] text-[var(--text-3)]">
          Prepared by {brandName}
        </footer>
      </main>
    </div>
  );
}
