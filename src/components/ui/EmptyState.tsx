import type { ComponentType, ReactNode } from "react";
import type { AppIconProps } from "@/components/icons";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/cn";

export function EmptyState({
  icon: Icon,
  title,
  help,
  action,
  className,
}: {
  icon: ComponentType<AppIconProps>;
  title: string;
  help: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col items-center gap-3 py-8 text-center", className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)] shadow-[var(--sh-btn)]">
        <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <div className="max-w-[360px]">
        <p className="text-[15px] font-medium text-[var(--text-1)]">{title}</p>
        <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">{help}</p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </Card>
  );
}
