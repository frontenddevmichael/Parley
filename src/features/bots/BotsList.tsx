import { useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { Bot, Plus } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";

export function BotsList({ workspaceId }: { workspaceId: string }) {
  const bots = useQuery(api.bots.list, { workspaceId: workspaceId as never });

  if (bots === undefined) {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.02em]">Bots</h1>
        <Link to="/onboarding">
          <Button size="sm">
            <Plus size={16} aria-hidden="true" /> New bot
          </Button>
        </Link>
      </div>

      {bots.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-3)]">
            <Bot size={24} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2 className="text-[17px] font-semibold">No bots yet</h2>
          <p className="max-w-sm text-[14px] text-[var(--text-2)]">
            A bot learns your business and answers customers. Set up your first one in three steps.
          </p>
          <Link to="/onboarding">
            <Button>Set up a bot</Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {bots.map((bot) => (
            <Card key={bot._id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{bot.name}</h2>
                <Chip tone={bot.status === "live" ? "accent" : "neutral"}>
                  {bot.status === "live" ? "Live" : bot.status === "paused" ? "Paused" : "Draft"}
                </Chip>
              </div>
              <p className="text-[13px] text-[var(--text-2)]">
                {bot.factsCount} confirmed facts · {bot.pendingCount} to review
              </p>
              {bot.waitingCount > 0 && (
                <p className="text-[13px] font-medium text-[var(--accent)]">{bot.waitingCount} waiting on you</p>
              )}
              <div className="mt-auto flex gap-2 pt-2">
                <Link to={`/app/bots/${bot._id}/knowledge`} className="flex-1">
                  <Button variant="secondary" className="w-full" size="sm">
                    Open
                  </Button>
                </Link>
                <Link to={`/app/bots/${bot._id}/sources/new`} className="flex-1">
                  <Button variant="ghost" className="w-full" size="sm">
                    Add source
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
