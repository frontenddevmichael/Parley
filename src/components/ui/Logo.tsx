import { cn } from "@/lib/cn";

/**
 * Parley mark: two offset half-discs. The back disc is the same ink at 40%,
 * which reads as the muted gray from the brand sheet in both themes.
 */
export function Logo({
  size = 20,
  className,
  label,
}: {
  size?: number;
  className?: string;
  label?: string;
}) {
  const height = Math.round((size * 60) / 52);
  return (
    <svg
      viewBox="-8 0 52 60"
      width={size}
      height={height}
      fill="currentColor"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("shrink-0", className)}
    >
      <path d="M15 0A22 22 0 0 0 15 44Z" />
      <path d="M21 16A22 22 0 0 1 21 60Z" opacity="0.4" />
    </svg>
  );
}
