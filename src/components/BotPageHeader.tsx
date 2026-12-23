import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "@/components/icons";

/** Quiet page head for bot screens: back link, bot name, big title, optional actions. */
export function BotPageHeader({
  botId,
  botName,
  title,
  actions,
}: {
  botId: string | undefined;
  botName: string;
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <Link
          to={`/app/bots/${botId}/knowledge`}
          aria-label="Back to knowledge"
          className="inline-flex min-h-[32px] items-center gap-1.5 text-[13px] text-[var(--text-3)] no-underline transition-colors hover:text-[var(--text-1)]"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span className="truncate">{botName}</span>
        </Link>
        <h1 className="mt-0.5 text-[32px] leading-[36px] font-semibold tracking-[-0.035em] text-[var(--text-1)] md:text-[38px] md:leading-[42px]">
          {title}
        </h1>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
