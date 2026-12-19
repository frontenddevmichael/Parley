import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

/**
 * Wraps children in a card with an animated monochrome shimmer border.
 * Use sparingly for highlight cards only; not on every surface.
 */
export function ShimmerBorder({
  children,
  className,
  duration = 4,
}: {
  children: ReactNode;
  className?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={cn("relative rounded-[var(--r-lg)] p-px", className)}>
      {!reduce && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[var(--r-lg)]"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, var(--ink) 60deg, transparent 120deg, transparent 360deg)",
            mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
            WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
            maskComposite: "exclude",
            WebkitMaskComposite: "xor",
            padding: "1px",
          }}
          animate={{ rotate: 360 }}
          transition={{ duration, repeat: Infinity, ease: "linear" }}
        />
      )}
      <div className="relative rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">{children}</div>
    </div>
  );
}
