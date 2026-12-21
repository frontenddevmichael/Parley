/** Readable label for a conversation channel. */
export function channelLabel(channel: string): string {
  if (channel === "widget") return "Website widget";
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "instagram") return "Instagram";
  return channel;
}

/** Chart fills for channels, in rank order; "hatch" renders the diagonal pattern. */
export const CHANNEL_FILLS = ["var(--ink)", "var(--info)", "hatch", "var(--text-3)"];
