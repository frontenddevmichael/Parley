export { formatNaira, formatNairaCompact, formatRelative, dayKey, periodKey } from "../../convex/lib/format";

/** Compact duration such as "1.4s" or "2m 5s". */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  return `${mins}m ${Math.round((ms % 60_000) / 1000)}s`;
}
