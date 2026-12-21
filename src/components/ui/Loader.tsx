import { useId } from "react";
import { cn } from "@/lib/cn";

type LoaderVariant = "swap" | "fill" | "talk";

// Brand mark geometry: two offset half-discs in a 52 x 60 viewBox.
const LEFT = "M15 0A22 22 0 0 0 15 44Z";
const RIGHT = "M21 16A22 22 0 0 1 21 60Z";

function clampProgress(value: number | undefined): number {
  if (value === undefined || Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * The Parley mark in motion. Monochrome, token-driven, no image files.
 *
 * - `swap`: the halves trade vertical places (default).
 * - `fill`: outlined mark revealed from the bottom by `progress` (0 to 1).
 * - `talk`: the halves pulse in turn, for "working" states.
 */
export function Loader({
  variant = "swap",
  size = 32,
  progress,
  label = "Loading",
  className,
}: {
  variant?: LoaderVariant;
  size?: number;
  progress?: number;
  label?: string;
  className?: string;
}) {
  const clipId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const resolved: LoaderVariant = variant === "fill" && progress === undefined ? "swap" : variant;
  const height = Math.round((size * 60) / 52);
  const level = clampProgress(progress);

  return (
    <svg
      viewBox="-8 0 52 60"
      width={size}
      height={height}
      role="status"
      aria-label={label}
      className={cn("shrink-0 overflow-visible", className)}
    >
      {resolved === "fill" ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <rect
                x={-8}
                width={52}
                y={60 - 60 * level}
                height={60 * level}
                className="transition-[y,height] duration-300 ease-out motion-reduce:transition-none"
              />
            </clipPath>
          </defs>
          <g fill="none" stroke="var(--ink)" strokeWidth={1.4}>
            <path d={LEFT} />
            <path d={RIGHT} />
          </g>
          <g fill="var(--ink)" clipPath={`url(#${clipId})`}>
            <path d={LEFT} />
            <path d={RIGHT} />
          </g>
        </>
      ) : resolved === "talk" ? (
        <>
          <path d={LEFT} fill="var(--ink)" className="parley-talk-left" />
          <path d={RIGHT} fill="var(--ink)" className="parley-talk-right" />
        </>
      ) : (
        <>
          <path d={LEFT} fill="var(--ink)" className="parley-swap-left" />
          <path d={RIGHT} fill="var(--ink-3)" className="parley-swap-right" />
        </>
      )}
    </svg>
  );
}
