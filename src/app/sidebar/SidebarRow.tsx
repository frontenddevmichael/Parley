import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Home } from "@/components/icons";
import { cn } from "@/lib/cn";
import { SidebarLabel } from "./motion";

type IconType = typeof Home;

type RowProps = {
  icon: IconType;
  label: string;
  collapsed: boolean;
  order?: number;
  active?: boolean;
  to?: string;
  onClick?: () => void;
  count?: number;
  attention?: boolean;
  trailing?: ReactNode;
  /** Smaller row for bot sub-sections. */
  small?: boolean;
  /** Indented row (bot tree). */
  indent?: boolean;
  /** Leave room on the right for a row action (delete button). */
  reserveRight?: boolean;
};

/**
 * One sidebar row. The icon sits in a fixed 52px cell so icons stay centred in
 * the 72px collapsed rail; the label blur-fades away when collapsed.
 */
export function SidebarRow({
  icon: Icon,
  label,
  collapsed,
  order = 0,
  active = false,
  to,
  onClick,
  count = 0,
  attention = false,
  trailing,
  small = false,
  indent = false,
  reserveRight = false,
}: RowProps) {
  const className = cn(
    "group relative flex w-full cursor-pointer items-center rounded-[var(--r-sm)] border-0 bg-transparent text-left no-underline transition-colors",
    small ? "h-8 text-[13px]" : "h-9 text-[14px]",
    indent && "pl-2",
    active
      ? "font-medium text-[var(--text-1)]"
      : "text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]",
  );
  const body = (
    <>
      {active && (
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full bg-[var(--accent)]"
        />
      )}
      <span
        className={cn(
          "flex h-full shrink-0 items-center justify-center",
          indent ? "w-8" : "w-[52px]",
        )}
      >
        <Icon size={small ? 16 : 18} aria-hidden="true" />
      </span>
      <SidebarLabel
        collapsed={collapsed}
        order={order}
        className={`flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap ${reserveRight ? "pr-9" : "pr-2.5"}`}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count > 0 && (
          <span
            className={cn(
              "tabular shrink-0 text-[11px]",
              attention
                ? "rounded-full bg-[var(--accent-soft)] px-1.5 font-medium text-[var(--accent)]"
                : "text-[var(--text-3)]",
            )}
          >
            {count}
          </span>
        )}
        {trailing}
      </SidebarLabel>
    </>
  );
  if (to) {
    return (
      <Link
        to={to}
        title={collapsed ? label : undefined}
        aria-current={active ? "page" : undefined}
        className={className}
      >
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={className}
    >
      {body}
    </button>
  );
}

/** Group heading ("Bots", "Analyze", "Account"); its text fades with the labels. */
export function SidebarSectionLabel({
  children,
  collapsed,
  order = 0,
}: {
  children: ReactNode;
  collapsed: boolean;
  order?: number;
}) {
  return (
    <p className="px-3 pb-1 pt-2 text-[12px] font-medium text-[var(--text-3)]">
      <SidebarLabel collapsed={collapsed} order={order} className="block whitespace-nowrap">
        {children}
      </SidebarLabel>
    </p>
  );
}
