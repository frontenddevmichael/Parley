import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

const EASE = [0.2, 0.8, 0.2, 1] as const;

const item = {
  hidden: { opacity: 0, y: 10, filter: "blur(8px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    // "none" afterwards so no stacking context / containing block lingers on the element
    transitionEnd: { filter: "none" },
    transition: { duration: 0.55, ease: EASE },
  },
};

type Props = { children: ReactNode; className?: string };

/** Parent that staggers its <Reveal> children in. Plays once on mount, so Convex live updates never replay it. */
export function Stagger({ children, className, gap = 0.06, delay = 0 }: Props & { gap?: number; delay?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }}
    >
      {children}
    </motion.div>
  );
}

/** Child of <Stagger>: blur + fade + rise into view. */
export function Reveal({ children, className }: Props) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}

/** Standalone blur-fade for a single element (no parent needed). */
export function BlurFade({ children, className, delay = 0 }: Props & { delay?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: item.hidden, show: { ...item.show, transition: { ...item.show.transition, delay } } }}
    >
      {children}
    </motion.div>
  );
}
