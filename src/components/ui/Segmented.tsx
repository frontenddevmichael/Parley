import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";

type Option<T> = { value: T; label: string };

/** Pill segmented control with a sliding active indicator. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--sh-inset)]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative z-0 cursor-pointer rounded-[var(--r-xs)] border-0 bg-transparent px-3 py-1 text-[13px] transition-colors",
              active ? "text-[var(--text-1)]" : "text-[var(--text-2)] hover:text-[var(--text-1)]",
            )}
          >
            {active && (
              <motion.span
                layoutId={id}
                className="absolute inset-0 -z-10 rounded-[var(--r-xs)] bg-[var(--bg-surface)] shadow-[var(--sh-btn)]"
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
