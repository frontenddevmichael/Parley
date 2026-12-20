import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatNaira } from "@/lib/format";
import { Check, Wallet, Warning } from "@/components/icons";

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

function statusChip(status: string) {
  if (status === "active") return <Chip tone="success">Active</Chip>;
  if (status === "past_due") return <Chip tone="warn">Payment failed</Chip>;
  if (status === "cancelled") return <Chip>Cancelled</Chip>;
  return <Chip>Free</Chip>;
}

function Meter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const over = limit > 0 && used >= limit;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="tabular text-[var(--text-2)]">
          {used} of {limit > 0 ? limit : "—"}
        </span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-[var(--ease)]"
          style={{
            width: `${pct}%`,
            background: over ? "var(--danger)" : "var(--ink)",
          }}
        />
      </div>
      {over && (
        <p className="text-[12px] leading-4 text-[var(--danger)]">
          Limit reached. Upgrade to add more.
        </p>
      )}
    </div>
  );
}

export function Billing() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const billing = useQuery(api.billing.current, workspaceId ? { workspaceId } : "skip");
  const usage = useQuery(api.billing.usage, workspaceId ? { workspaceId } : "skip");
  const startCheckout = useAction(api.billing.startCheckout);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (current === undefined || billing === undefined || usage === undefined) {
    return <Skeleton className="h-[480px] w-full" />;
  }
  if (!workspaceId) {
    return <p className="text-[14px] text-[var(--text-3)]">Sign out and sign in again to create your workspace.</p>;
  }

  const canManage = billing.role === "owner" || billing.role === "admin";
  const plans = billing.plans as PlanRow[];
  const currentKey = billing.plan?.key ?? usage.planKey;
  const subscription = billing.subscription;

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

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Billing</h1>
        <p className="mt-1 text-[13px] text-[var(--text-2)]">
          Your plan, this month&apos;s usage, and payment records.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Current plan</h2>
            {subscription ? statusChip(subscription.status) : <Chip>Free</Chip>}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[28px] font-light leading-8 tracking-[-0.02em]">{usage.planName}</p>
              <p className="mt-1 text-[13px] text-[var(--text-2)]">
                {billing.plan && billing.plan.priceKobo > 0
                  ? `${formatNaira(billing.plan.priceKobo)} per month`
                  : "No monthly charge"}
              </p>
            </div>
          </div>
          {subscription && subscription.status === "active" && subscription.renewsAt && (
            <p className="text-[13px] text-[var(--text-2)]">
              Renews on {formatDate(subscription.renewsAt)}
            </p>
          )}
          {subscription && subscription.status === "past_due" && (
            <p className="flex items-start gap-2 text-[13px] leading-5 text-[var(--warn)]">
              <Warning size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              The last payment failed. Your plan stays active during the grace period. Update your card in Paystack.
            </p>
          )}
          <div className="mt-1 flex flex-col gap-2.5">
            <Meter
              label="Conversations"
              used={usage.conversations}
              limit={usage.limits?.conversations ?? 0}
            />
            <Meter
              label="Pages crawled"
              used={usage.pagesCrawled}
              limit={usage.limits?.pages ?? 0}
            />
            <Meter label="Bots" used={usage.bots} limit={usage.limits?.bots ?? 0} />
          </div>
          <p className="text-[12px] text-[var(--text-3)]">
            Counters reset each month. Usage period: {usage.period}.
          </p>
        </section>

        <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <h2 className="text-[15px] font-semibold">Invoices</h2>
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
              <Wallet size={20} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-medium">No invoices yet</p>
            <p className="max-w-[300px] text-[13px] leading-5 text-[var(--text-2)]">
              Paystack emails a receipt for each payment. Your plan and renewal date update here after each
              payment webhook.
            </p>
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Compare plans</h2>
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
                ? "Set PAYSTACK_SECRET_KEY and the Paystack plan code to enable checkout."
                : undefined;
            return (
              <div
                key={plan.key}
                className={
                  isCurrent
                    ? "flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-2)]"
                    : "flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]"
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[16px] font-semibold">{plan.name}</h3>
                  {isCurrent && <Chip tone="accent">Current plan</Chip>}
                </div>
                <p className="text-[24px] font-light leading-7 tracking-[-0.02em]">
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
                </ul>
                <div className="mt-auto pt-2">
                  {isCurrent ? (
                    <Button variant="secondary" className="w-full" disabled>
                      Current plan
                    </Button>
                  ) : !paid ? (
                    <Button variant="secondary" className="w-full" disabled>
                      Free plan
                    </Button>
                  ) : (
                    <Button
                      className="w-full"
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
