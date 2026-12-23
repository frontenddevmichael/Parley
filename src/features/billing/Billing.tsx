import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { Donut } from "@/components/charts/ChartKit";
import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Check, Clock, Users, Wallet, Warning } from "@/components/icons";

type PlanRow = {
  key: string;
  name: string;
  priceKobo: number;
  limits: {
    conversations: number;
    pages: number;
    bots: number;
    members: number;
    whiteLabel: boolean;
  };
  checkoutReady: boolean;
};

function formatDate(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Date(year, month - 1, 1).toLocaleDateString("en-NG", { month: "long", year: "numeric" });
}

function Dot() {
  return <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />;
}

function statusChip(status: string | undefined) {
  if (status === "active")
    return (
      <Chip tone="success">
        <Dot />
        Active
      </Chip>
    );
  if (status === "past_due")
    return (
      <Chip tone="warn">
        <Dot />
        Payment failed
      </Chip>
    );
  if (status === "cancelled")
    return (
      <Chip>
        <Dot />
        Cancelled
      </Chip>
    );
  return null;
}

function RingMetric({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const reached = limit > 0 && used >= limit;
  const over = limit > 0 && used > limit;
  const fill = over ? "var(--danger)" : reached ? "var(--warn)" : "var(--ink)";
  return (
    <div className="flex items-center gap-2.5">
      <div aria-hidden="true" className="shrink-0">
        <Donut
          size={44}
          segments={[
            { name: "Used", value: used, fill },
            { name: "Remaining", value: Math.max(0, limit - used), fill: "hatch" },
          ]}
        >
          <span className="tabular text-[10px] font-medium leading-none">
            {limit > 0 ? `${pct}%` : used}
          </span>
        </Donut>
      </div>
      <div className="min-w-0">
        <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">{label}</p>
        <p className="tabular text-[13px] font-medium leading-5">
          {limit > 0 ? `of ${limit.toLocaleString("en-NG")}` : "unlimited"}
        </p>
      </div>
    </div>
  );
}

export function Billing() {
  const current = useQuery(api.workspaces.current);
  const me = useQuery(api.users.me);
  const workspaceId = current?.workspace._id;
  const billing = useQuery(api.billing.current, workspaceId ? { workspaceId } : "skip");
  const usage = useQuery(api.billing.usage, workspaceId ? { workspaceId } : "skip");
  const startCheckout = useAction(api.billing.startCheckout);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissedSeats, setDismissedSeats] = useState<string | null>(() => {
    try {
      return localStorage.getItem("parley.seatBannerDismissed");
    } catch {
      return null;
    }
  });

  if (current === undefined || me === undefined || billing === undefined || usage === undefined) {
    return <Skeleton className="h-[480px] w-full" />;
  }
  if (!workspaceId) {
    return <p className="text-[14px] text-[var(--text-3)]">Sign out and sign in again to create your workspace.</p>;
  }

  const canManage = billing.role === "owner" || billing.role === "admin";
  const plans = billing.plans as PlanRow[];
  const currentKey = billing.plan?.key ?? usage.planKey;
  const subscription = billing.subscription;
  const paidSubscription = subscription && subscription.status !== "free" ? subscription : null;
  const priceKobo = billing.plan?.priceKobo ?? 0;

  const seatLimit = usage.limits?.members ?? 0;
  const seatSignature = `${workspaceId}:${usage.members}:${seatLimit}`;
  const showSeatBanner = seatLimit > 0 && dismissedSeats !== seatSignature;

  const nextPlan = plans.find((plan) => plan.key !== currentKey && plan.priceKobo > priceKobo) ?? null;

  const conversationLimit = usage.limits?.conversations ?? 0;
  const usageMetrics = [
    { label: "Conversations", used: usage.conversations, limit: conversationLimit },
    { label: "Pages crawled", used: usage.pagesCrawled, limit: usage.limits?.pages ?? 0 },
    { label: "Bots", used: usage.bots, limit: usage.limits?.bots ?? 0 },
  ];
  const hitMetric =
    usageMetrics.find((metric) => metric.limit > 0 && metric.used > metric.limit) ??
    usageMetrics.find((metric) => metric.limit > 0 && metric.used >= metric.limit) ??
    null;
  const hitOver = hitMetric ? hitMetric.used > hitMetric.limit : false;

  const scrollToPlans = () => {
    const target = document.getElementById("plans");
    if (!target) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  };

  const dismissSeats = () => {
    setDismissedSeats(seatSignature);
    try {
      localStorage.setItem("parley.seatBannerDismissed", seatSignature);
    } catch {
      // The banner still stays dismissed for this visit.
    }
  };

  const checkout = async (planKey: string) => {
    if (busyPlan) return;
    setError(null);
    setBusyPlan(planKey);
    try {
      const result = await startCheckout({ workspaceId, planKey });
      window.location.assign(result.authorizationUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusyPlan(null);
    }
  };

  const seatSegments = [
    { name: "Used seats", value: usage.members, fill: "var(--ink)" },
    { name: "Available seats", value: Math.max(0, seatLimit - usage.members), fill: "hatch" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Billing</h1>
        <p className="mt-1 text-[13px] text-[var(--text-2)]">
          Your plan, seats, this month&apos;s usage and payment records.
        </p>
      </div>

      <section className="flex flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Usage</h2>
            <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">
              This month against your plan limits. Counters reset at the start of each month.
            </p>
          </div>
          <span className="text-[12px] leading-5 text-[var(--text-3)]">{periodLabel(usage.period)}</span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {usageMetrics.map((metric) => (
            <RingMetric key={metric.label} label={metric.label} used={metric.used} limit={metric.limit} />
          ))}
        </div>

        {hitMetric && (
          <p className={cn("mt-4 text-[12px] leading-4", hitOver ? "text-[var(--danger)]" : "text-[var(--warn)]")}>
            {hitMetric.label} limit reached. Upgrade to add more.
          </p>
        )}
      </section>

      {showSeatBanner && (
        <section
          aria-label="Seats"
          className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="flex items-center gap-3 sm:contents">
            <div aria-hidden="true" className="shrink-0">
              <Donut size={44} segments={seatSegments}>
                <span className="tabular text-[11px] font-medium leading-3">{usage.members}</span>
              </Donut>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium leading-5">
                You&apos;ve used {usage.members} out of {seatLimit} available seats
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-[var(--text-2)]">
                Upgrade to a bigger plan to unlock more team members.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1 bg-[var(--bg-surface-2)] sm:flex-none"
              onClick={dismissSeats}
            >
              Dismiss
            </Button>
            {nextPlan && canManage && (
              <Button size="sm" className="flex-1 sm:flex-none" onClick={scrollToPlans}>
                Upgrade plan
              </Button>
            )}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <section className="flex flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-[15px] font-semibold">{usage.planName}</h2>
              {statusChip(paidSubscription?.status)}
            </div>
            {nextPlan && canManage && (
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 bg-[var(--bg-surface-2)]"
                onClick={scrollToPlans}
              >
                Upgrade plan
              </Button>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">
            {priceKobo > 0
              ? "Billed monthly through Paystack. Change plans whenever you need."
              : "No card needed on the free plan. Upgrade whenever the workspace grows."}
          </p>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <p className="text-[32px] font-light leading-9 tracking-[-0.03em]">
              {priceKobo > 0 ? formatNaira(priceKobo) : "Free"}
              {priceKobo > 0 && (
                <span className="ml-1.5 text-[13px] font-normal tracking-normal text-[var(--text-3)]">/ month</span>
              )}
            </p>
            <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-2)]">
              <Users size={14} className="text-[var(--text-3)]" aria-hidden="true" />
              {usage.members} of {seatLimit > 0 ? seatLimit : "—"} seats
            </div>
          </div>

          {paidSubscription?.status === "active" && paidSubscription.renewsAt && (
            <p className="mt-auto flex items-center gap-1.5 pt-4 text-[13px] text-[var(--text-2)]">
              <Clock size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
              Renews on {formatDate(paidSubscription.renewsAt)}
            </p>
          )}
          {paidSubscription?.status === "past_due" && (
            <p className="mt-auto flex items-start gap-2 pt-4">
              <span className="flex items-start gap-2 rounded-[var(--r-md)] bg-[var(--warn-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--warn)]">
                <Warning size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                The last payment failed. Your plan stays active during the grace period. Update your card in Paystack.
              </span>
            </p>
          )}
          {!paidSubscription && (
            <p className="mt-auto pt-4 text-[12px] text-[var(--text-3)]">No renewal on the free plan.</p>
          )}
        </section>

        <section className="flex flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[15px] font-semibold">Payment method</h2>
            {paidSubscription ? (
              <Chip tone="success">
                <Dot />
                Active
              </Chip>
            ) : (
              <Chip>None yet</Chip>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">Card payments for this workspace.</p>

          <div className="mt-5 flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface)] text-[var(--text-1)]">
              <Wallet size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium leading-5">Paystack</p>
              <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">
                {me.email ?? "No email on file"}
              </p>
            </div>
          </div>

          <p className="mt-auto pt-4 text-[12px] leading-5 text-[var(--text-3)]">
            {paidSubscription?.renewsAt
              ? `Next charge on ${formatDate(paidSubscription.renewsAt)}. `
              : "No card on file yet. Choose a plan to set one up. "}
            Card details are handled by Paystack, never stored by Parley.
          </p>
        </section>
      </div>

      <section className="flex flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Billing history</h2>
          {!paidSubscription && <span className="text-[12px] text-[var(--text-3)]">Nothing charged yet</span>}
        </div>
        <div className="mt-4 flex items-center gap-3 py-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Wallet size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium leading-5">No invoices yet</p>
            <p className="text-[12px] leading-5 text-[var(--text-3)]">
              Paystack emails a receipt for each payment.
            </p>
          </div>
        </div>
      </section>

      <section id="plans" className="flex scroll-mt-20 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Plans</h2>
          {!canManage && (
            <p className="text-[12px] text-[var(--text-3)]">Only owners and admins can change the plan.</p>
          )}
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
          >
            {error}
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const isCurrent = plan.key === currentKey;
            const paid = plan.priceKobo > 0;
            const notConfigured = paid && (!billing.billingConfigured || !plan.checkoutReady);
            const busy = busyPlan === plan.key;
            const disabledReason = !canManage
              ? "Only owners and admins can change the plan."
              : notConfigured
                ? "Payments are not set up yet. Ask an admin to finish billing setup."
                : undefined;
            return (
              <div
                key={plan.key}
                className={cn(
                  "flex flex-col gap-4 rounded-[var(--r-lg)] p-5",
                  isCurrent ? "bg-[var(--bg-surface-2)]" : "bg-[var(--bg-surface)]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[16px] font-semibold">{plan.name}</h3>
                  {isCurrent && (
                    <Chip tone="accent">
                      <Dot />
                      Current
                    </Chip>
                  )}
                </div>
                <p className="text-[26px] font-light leading-8 tracking-[-0.02em]">
                  {paid ? formatNaira(plan.priceKobo) : "Free"}
                  {paid && <span className="ml-1 text-[13px] font-normal text-[var(--text-3)]">/ month</span>}
                </p>
                <ul className="flex flex-col gap-1.5 text-[13px] text-[var(--text-2)]">
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    {plan.limits.conversations.toLocaleString("en-NG")} conversations / month
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    {plan.limits.pages.toLocaleString("en-NG")} pages crawled / month
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    {plan.limits.bots} {plan.limits.bots === 1 ? "bot" : "bots"}
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    {plan.limits.members} team {plan.limits.members === 1 ? "member" : "members"}
                  </li>
                  {plan.limits.whiteLabel && (
                    <li className="flex items-center gap-2">
                      <Check size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                      White-label branding
                    </li>
                  )}
                </ul>
                <div className="mt-auto pt-1">
                  {isCurrent ? (
                    <p className="text-[12px] text-[var(--text-3)]">The plan this workspace is on.</p>
                  ) : !paid ? (
                    <Button variant="secondary" className="w-full" disabled>
                      Free plan
                    </Button>
                  ) : (
                    <Button
                      className={cn("w-full", notConfigured && "bg-[var(--bg-surface-2)]")}
                      variant={notConfigured ? "secondary" : "primary"}
                      disabled={!canManage || notConfigured || busyPlan !== null}
                      title={disabledReason}
                      onClick={() => void checkout(plan.key)}
                    >
                      {busy ? "Opening Paystack…" : notConfigured ? "Not configured" : `Choose ${plan.name}`}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {plans.length === 0 && (
          <p className="text-[13px] text-[var(--text-3)]">No plans are available yet. Run the seed to add them.</p>
        )}
      </section>
    </div>
  );
}
