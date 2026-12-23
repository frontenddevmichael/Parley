import { useEffect } from "react";
import { X } from "@/components/icons";
import { BlurFade } from "@/components/motion/Reveal";
import { Ledger } from "./Ledger";

/**
 * The activity ledger as a dialog over the current screen, opened from the
 * notifications popover (or the command palette) instead of navigating away.
 */
export function LedgerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[6vh]"
      onClick={() => onOpenChange(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Activity ledger"
        className="flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--r-xl)] bg-[var(--bg-canvas)]"
        onClick={(event) => event.stopPropagation()}
      >
        <BlurFade className="flex min-h-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-2 px-5 pb-1 pt-4">
            <div>
              <h2 className="text-[15px] leading-6 font-semibold tracking-[-0.01em]">Activity</h2>
              <p className="text-[12px] leading-4 text-[var(--text-3)]">Every change Parley or your team makes.</p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => onOpenChange(false)}
              aria-label="Close activity"
              className="cursor-pointer rounded-[var(--r-xs)] border-0 bg-transparent p-1.5 text-[var(--text-3)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            <Ledger embedded />
          </div>
        </BlurFade>
      </div>
    </div>
  );
}
