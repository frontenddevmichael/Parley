import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Logo } from "@/components/ui/Logo";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTheme } from "@/lib/theme";
import { formatNaira } from "@/lib/format";
import { ArrowRight, Check, Moon, Sun } from "@/components/icons";

const inkButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--r-md)] bg-[var(--ink)] px-5 text-[15px] font-medium text-[var(--ink-text)] transition-opacity duration-150 hover:opacity-90";
const quietButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-5 text-[15px] font-medium text-[var(--text-1)] transition-colors duration-150 hover:bg-[var(--bg-sunken)]";

type PlanLimits = {
  conversations: number;
  pages: number;
  bots: number;
  members: number;
  whiteLabel: boolean;
};

const LIMIT_ROWS: Array<{ label: string; value: (limits: PlanLimits) => string }> = [
  { label: "Conversations each month", value: (limits) => limits.conversations.toLocaleString("en-NG") },
  { label: "Pages crawled each month", value: (limits) => limits.pages.toLocaleString("en-NG") },
  { label: "Bots", value: (limits) => String(limits.bots) },
  { label: "Team members", value: (limits) => String(limits.members) },
  { label: "White-label branding", value: (limits) => (limits.whiteLabel ? "Included" : "Not included") },
];

/** Public pricing page. Reads the seeded plans from the public query. */
export function PricingPublic() {
  const plans = useQuery(api.plans.listPublic);
  const { resolved, setTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-1)]">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5">
        <Link to="/" aria-label="Parley home" className="flex items-center gap-2.5">
          <Logo size={20} className="text-[var(--text-1)]" />
          <span className="text-[17px] font-semibold tracking-[-0.01em]">Parley</span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            {resolved === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <Link to="/login" className={quietButton + " h-10 px-4 text-[14px]"}>
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1120px] px-5 pb-20 pt-14 sm:pt-20">
        <h1 className="text-[38px] font-semibold leading-[42px] tracking-[-0.03em] sm:text-[56px] sm:leading-[60px]">
          Simple pricing
        </h1>
        <p className="mt-5 max-w-[56ch] text-[17px] leading-7 text-[var(--text-2)]">
          Start free. Upgrade when your business grows. Prices are in Naira, billed each month.
        </p>

        {plans === undefined ? (
          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-[360px] rounded-[var(--r-xl)]" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <p className="mt-10 text-[15px] text-[var(--text-2)]">
            Plans are not available right now. Please check back later.
          </p>
        ) : (
          <ul className="mt-10 grid list-none grid-cols-1 gap-5 p-0 md:grid-cols-3">
            {plans.map((plan) => (
              <li
                key={plan.key}
                className="flex min-w-0 flex-col gap-5 rounded-[var(--r-xl)] bg-[var(--bg-surface)] p-6"
              >
                <div>
                  <h2 className="text-[19px] font-semibold tracking-[-0.01em]">{plan.name}</h2>
                  <p className="mt-2 flex flex-wrap items-baseline gap-1.5">
                    <span className="tabular text-[32px] font-semibold leading-10 tracking-[-0.02em]">
                      {plan.priceKobo > 0 ? formatNaira(plan.priceKobo) : "Free"}
                    </span>
                    {plan.priceKobo > 0 && (
                      <span className="text-[14px] text-[var(--text-3)]">each month</span>
                    )}
                  </p>
                </div>
                <ul className="flex flex-1 list-none flex-col gap-2.5 p-0 text-[15px] text-[var(--text-2)]">
                  {LIMIT_ROWS.map((row) => (
                    <li key={row.label} className="flex items-start gap-2.5">
                      <Check size={16} aria-hidden="true" className="mt-1 shrink-0 text-[var(--ok)]" />
                      <span>
                        {row.label}: {row.value(plan.limits)}
                      </span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/login"
                  className={(plan.priceKobo === 0 ? quietButton : inkButton) + " w-full"}
                  aria-label={plan.priceKobo === 0 ? "Start free" : `Choose ${plan.name}`}
                >
                  {plan.priceKobo === 0 ? "Start free" : `Choose ${plan.name}`}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-8 max-w-[60ch] text-[13px] leading-5 text-[var(--text-3)]">
          Payments are handled by Paystack. Change your plan at any time from Billing inside the app.
        </p>
      </main>

      <footer className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-5 pb-10 pt-4 text-[13px] text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Logo size={16} className="text-[var(--text-2)]" />
          <span>Parley</span>
        </div>
        <div className="flex items-center gap-5">
          <Link to="/" className="transition-colors hover:text-[var(--text-1)]">
            Home
          </Link>
          <Link to="/login" className="transition-colors hover:text-[var(--text-1)]">
            Sign in
          </Link>
          <span className="tabular">© 2026 Parley</span>
        </div>
      </footer>
    </div>
  );
}
