/** Format integer kobo as Naira, e.g. 1250000 -> "₦12,500". */
export function formatNaira(kobo: number): string {
  const naira = kobo / 100;
  const hasFraction = Math.round(kobo) % 100 !== 0;
  const formatted = naira.toLocaleString("en-NG", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `₦${formatted}`;
}

/** Format integer kobo with a compact suffix for large figures (used on stat cards). */
export function formatNairaCompact(kobo: number): string {
  const naira = kobo / 100;
  if (Math.abs(naira) < 100000) return formatNaira(kobo);
  const units = [
    { value: 1_000_000_000, suffix: "b" },
    { value: 1_000_000, suffix: "m" },
    { value: 1_000, suffix: "k" },
  ];
  const unit = units.find((u) => Math.abs(naira) >= u.value);
  if (!unit) return formatNaira(kobo);
  const short = (naira / unit.value).toLocaleString("en-NG", { maximumFractionDigits: 1 });
  return `₦${short}${unit.suffix}`;
}

/** Relative time such as "2h ago". */
export function formatRelative(timestampMs: number, nowMs = Date.now()): string {
  const diff = Math.max(0, nowMs - timestampMs);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

/** Current period key, YYYY-MM in a given IANA time zone. */
export function periodKey(timestampMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(timestampMs));
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

/** Day key, YYYY-MM-DD in a given IANA time zone. */
export function dayKey(timestampMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestampMs));
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}
