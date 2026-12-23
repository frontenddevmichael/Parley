import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

/** Design-system ease: cubic-bezier(0.2, 0.8, 0.2, 1). */
export const EASE = [0.2, 0.8, 0.2, 1] as const;

const item = {
  hidden: { opacity: 0, y: 8, filter: "blur(6px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    // "none" afterwards so no filter / stacking context lingers on the element.
    transitionEnd: { filter: "none" },
    transition: { duration: 0.45, ease: EASE },
  },
};

/** Staggers its <SidebarItem> children in on mount (35ms each, capped inside the label). */
export function SidebarStagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.035, delayChildren: 0.02 } } }}
    >
      {children}
    </motion.div>
  );
}

/** One staggered block: blur + fade + rise into view once, on mount. */
export function SidebarItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}

/**
 * Text that blur-fades out when the sidebar collapses, and staggers back in
 * when it expands. `order` sets the stagger position (capped at 8 items, per
 * the design system: 35ms per item).
 */
export function SidebarLabel({
  collapsed,
  order = 0,
  className,
  children,
}: {
  collapsed: boolean;
  order?: number;
  className?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const delay = collapsed ? 0 : Math.min(order, 8) * 0.035;
  return (
    <motion.span
      initial={false}
      animate={
        reduce
          ? { opacity: collapsed ? 0 : 1 }
          : {
              opacity: collapsed ? 0 : 1,
              x: collapsed ? -6 : 0,
              filter: collapsed ? "blur(5px)" : "blur(0px)",
            }
      }
      transition={reduce ? { duration: 0 } : { duration: 0.2, ease: EASE, delay }}
      className={className}
    >
      {children}
    </motion.span>
  );
}
