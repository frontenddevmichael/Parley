import type { ComponentType, ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { Card } from "@/components/ui/Card";
import type { AppIconProps } from "@/components/icons";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "ok" | "warn" | "info";

type Props = {
  label: ReactNode;
  icon: ComponentType<AppIconProps>;
  /** number animates (NumberFlow); string renders as-is (use for money / "—"). */
  value: number | string;
  suffix?: string;
  caption?: ReactNode;
  tone?: Tone;
  className?: string;
};

const TONE_COLOR: Record<Tone, string> = {
  neutral: "var(--text-3)",
  ok: "var(--ok)",
  warn: "var(--warn)",
  info: "var(--info)",
};

/** Stat card: quiet label, an inset numeral panel with a contextual icon, a hairline, then the caption. */
export function KpiCard({ label, icon: Icon, value, suffix, caption, tone = "neutral", className }: Props) {
  return (
    <Card className={cn("flex flex-col  p-4", className)} hoverable>
      <span className="text-[13px] leading-[18px] text-[var(--text-2)]">{label}</span>
      <div className="flex items-start justify-between  rounded-[var(--r-md)] px-0 py-0">
        <span className="tabular min-w-0 text-[36px] leading-[40px] font-medium tracking-[-0.03em] text-[var(--text-1)]">
          {typeof value === "number" ? <NumberFlow value={value} suffix={suffix} /> : value}
        </span>
        <Icon size={16} weight="duotone" aria-hidden="true" className="mt-1 shrink-0" style={{ color: TONE_COLOR[tone] }} />
      </div>
      <div className="h-px " aria-hidden="true" />
      {caption && <span className="text-[12px] leading-4 text-[var(--text-3)]">{caption}</span>}
    </Card>
  );
}
