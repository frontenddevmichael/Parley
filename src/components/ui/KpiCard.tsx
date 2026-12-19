import type { ComponentType, ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { Card } from "@/components/ui/Card";
import { Spark } from "@/components/charts/ChartKit";
import type { AppIconProps } from "@/components/icons";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "ok" | "warn" | "info";

const toneBubble: Record<Tone, string> = {
  neutral: "bg-[var(--bg-surface-2)] text-[var(--text-1)]",
  ok: "bg-[var(--ok-soft)] text-[var(--ok)]",
  warn: "bg-[var(--warn-soft)] text-[var(--warn)]",
  info: "bg-[var(--info-soft)] text-[var(--info)]",
};

type Props = {
  label: ReactNode;
  icon: ComponentType<AppIconProps>;
  /** number animates (NumberFlow); string renders as-is (use for money / "—"). */
  value: number | string;
  suffix?: string;
  caption?: ReactNode;
  tone?: Tone;
  spark?: { data: object[]; dataKey: string };
  className?: string;
};

/** Compact metric card: icon bubble, animated numeral, caption, optional sparkline. */
export function KpiCard({ label, icon: Icon, value, suffix, caption, tone = "neutral", spark, className }: Props) {
  return (
    <Card className={cn("flex flex-col gap-2.5 p-3", className)} hoverable>
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--r-xs)]", toneBubble[tone])}>
          <Icon size={14} weight="duotone" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 items-center gap-1 truncate text-[13px] text-[var(--text-2)]">{label}</span>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="tabular text-[28px] leading-[32px] font-light tracking-[-0.03em] text-[var(--text-1)]">
            {typeof value === "number" ? <NumberFlow value={value} suffix={suffix} /> : value}
          </div>
          {caption && <div className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">{caption}</div>}
        </div>
        {spark && (
          <div className="w-24 shrink-0">
            <Spark data={spark.data} dataKey={spark.dataKey} color={tone === "ok" ? "var(--ok)" : "var(--ink)"} />
          </div>
        )}
      </div>
    </Card>
  );
}
