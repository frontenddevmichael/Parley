import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
};

export function Button({ variant = "primary", size = "md", className, children, ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[var(--r-md)] font-medium transition-all duration-150 ease-[var(--ease)] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer border-0";
  const sizes: Record<Size, string> = {
    sm: "h-8 px-3 text-[13px]",
    md: "h-10 px-4 text-[14px]",
    lg: "h-11 px-5 text-[15px]",
  };
  const variants: Record<Variant, string> = {
    primary: "bg-[var(--ink)] text-[var(--ink-text)] shadow-[var(--sh-ink)] hover:opacity-90",
    secondary:
      "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-btn)] hover:shadow-[var(--sh-1)]",
    ghost: "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]",
  };
  return (
    <button className={cn(base, sizes[size], variants[variant], className)} {...rest}>
      {children}
    </button>
  );
}
