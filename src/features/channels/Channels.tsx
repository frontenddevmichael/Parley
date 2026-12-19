import { Link, useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatRelative } from "@/lib/format";
import { ArrowLeft, MessageCircle, Globe, Instagram } from "@/components/icons";

export function Channels() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  if (data === undefined) return <Skeleton className="h-[420px] w-full" />;
  const widgetLive = data.bot.status === "live";
  const seen = data.bot.widget.lastSeenAt;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/app/bots/${botId}/knowledge`}
          aria-label="Back to knowledge"
          className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div>
          <p className="text-[13px] text-[var(--text-3)]">{data.bot.name}</p>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Channels</h1>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Globe size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">Website widget</h2>
              <Chip tone={widgetLive ? "accent" : "neutral"}>
                {widgetLive ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft"}
              </Chip>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-2)]">
              {seen
                ? `Seen on ${data.bot.widget.lastSeenDomain ?? "your site"} ${formatRelative(seen)}`
                : "Not detected yet. Install the snippet on your website."}
            </p>
            {data.bot.widget.allowedDomains.length === 0 && (
              <p className="mt-1 text-[13px] text-[var(--warn)]">Add an allowed domain before going live.</p>
            )}
            {data.bot.widget.allowedDomains.length > 0 && (
              <p className="mt-1 text-[12px] text-[var(--text-3)]">
                Allowed on {data.bot.widget.allowedDomains.join(", ")}
              </p>
            )}
          </div>
          <Link to={`/app/bots/${botId}/widget`}>
            <Button size="sm" variant="secondary">
              Widget settings
            </Button>
          </Link>
        </section>

        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <MessageCircle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">WhatsApp</h2>
              <Chip>Not connected</Chip>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-2)]">
              Answer WhatsApp messages with Parley. No activity yet.
            </p>
          </div>
          <Button size="sm" variant="secondary" disabled title="WhatsApp arrives in Phase 5">
            Connect
          </Button>
        </section>

        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Instagram size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">Instagram</h2>
              <Chip>Not connected</Chip>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-2)]">
              Answer Instagram DMs with Parley. No activity yet.
            </p>
          </div>
          <Button size="sm" variant="secondary" disabled title="Instagram arrives in Phase 7">
            Connect
          </Button>
        </section>
      </div>
    </div>
  );
}
