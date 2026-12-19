import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3.5 text-[14px] text-[var(--text-1)] shadow-[var(--sh-inset)] transition-shadow duration-150 placeholder:text-[var(--text-3)] focus:bg-[var(--bg-surface)] focus:shadow-[var(--sh-focus)] focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
}
