import { Download, X } from "lucide-react";
import { useInstallPrompt } from "@/lib/pwa";

export function InstallPrompt() {
  const { canInstall, promptInstall, dismissInstall } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--sh-1)]">
      <div className="flex min-w-0 items-center gap-2.5">
        <Download size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
        <p className="text-[13px] leading-5 text-[var(--text-2)]">
          <span className="font-medium text-[var(--text-1)]">Install Parley</span> for quick access from your home screen or dock.
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="min-h-[32px] cursor-pointer rounded-full border-0 bg-[var(--text-1)] px-3.5 text-[13px] font-medium text-[var(--bg-canvas)]"
        >
          Install
        </button>
        <button
          type="button"
          onClick={dismissInstall}
          aria-label="Dismiss install prompt"
          className="cursor-pointer rounded-full border-0 bg-transparent p-1.5 text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
        >
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
