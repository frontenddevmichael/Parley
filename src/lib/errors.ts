/**
 * Turns a Convex function error into one readable line: drops the transport
 * prefixes and the stack frames Convex appends to the message.
 */
export function friendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const cleaned = raw
    .replace(/\[CONVEX [^\]]*\]\s*/g, "")
    .replace(/\[Request ID: [^\]]*\]\s*/g, "")
    .replace(/Server Error/gi, "")
    .replace(/Uncaught Error:/gi, "")
    .replace(/\s+at\s+[^\n(]+\([^)]*\)/g, "")
    .replace(/\s+Called by client\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}
