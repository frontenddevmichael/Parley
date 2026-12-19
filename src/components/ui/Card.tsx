import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type CardProps = HTMLAttributes<HTMLDivElement> & { hoverable?: boolean };

export function Card({ className, hoverable, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "card",
        hoverable &&
          "transition-[transform,box-shadow] duration-200 ease-[var(--ease)] hover:-translate-y-0.5 hover:shadow-[var(--sh-2)]",
        className,
      )}
      {...rest}
    />
  );
}
