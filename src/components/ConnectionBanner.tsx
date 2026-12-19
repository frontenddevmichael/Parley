import { useConvexConnectionState } from "convex/react";

export function ConnectionBanner() {
  const state = useConvexConnectionState();
  if (state.isWebSocketConnected) return null;
  return (
    <div
      role="status"
      className="flex w-full items-center justify-center gap-2 bg-[var(--accent-soft)] px-4 py-1.5 text-[13px] font-medium text-[var(--accent)]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
      Reconnecting…
    </div>
  );
}
