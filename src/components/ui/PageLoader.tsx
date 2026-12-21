import { useEffect, useState } from "react";
import { Loader } from "./Loader";
import { cn } from "@/lib/cn";
import { useDelayedFlag } from "@/lib/useDelayedFlag";

/**
 * Full-page loading state: the 64px swap mark, then the wordmark.
 * Nothing renders for the first 300ms so fast loads never flash.
 */
export function PageLoader({ className }: { className?: string }) {
  const visible = useDelayedFlag(300);
  const [wordmark, setWordmark] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const id = window.setTimeout(() => setWordmark(true), 600);
    return () => window.clearTimeout(id);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className={cn("flex min-h-[40vh] flex-col items-center justify-center gap-4", className)}>
      <Loader variant="swap" size={64} label="Loading Parley" />
      <span
        aria-hidden="true"
        className={cn(
          "text-[18px] font-light tracking-[-0.035em] text-[var(--text-1)] transition-opacity duration-500",
          wordmark ? "opacity-100" : "opacity-0",
        )}
      >
        parley
      </span>
    </div>
  );
}
