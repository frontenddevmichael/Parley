/** Readable label for a conversation channel. */
export function channelLabel(channel: string): string {
  if (channel === "widget") return "Website widget";
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "instagram") return "Instagram";
  return channel;
}

/** Chart fills for channels, in rank order. */
export const CHANNEL_FILLS = ["#6366f1", "#22c55e", "#ec4899", "#f59e0b"];
