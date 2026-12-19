import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

export function TextShimmer({
  children,
  className,
  duration = 2.5,
}: {
  children: ReactNode;
  className?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) {
    return <span className={cn("text-[var(--text-1)]", className)}>{children}</span>;
  }
  return (
    <motion.span
      className={cn("inline-block bg-clip-text text-transparent", className)}
      style={{
        backgroundImage:
          "linear-gradient(110deg, var(--text-3) 0%, var(--text-3) 40%, var(--text-1) 50%, var(--text-3) 60%, var(--text-3) 100%)",
        backgroundSize: "200% 100%",
      }}
      animate={{ backgroundPosition: ["200% 0", "-200% 0"] }}
      transition={{ duration, repeat: Infinity, ease: "linear" }}
    >
      {children}
    </motion.span>
  );
}
