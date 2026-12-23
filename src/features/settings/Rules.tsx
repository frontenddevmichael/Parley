import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft, ChevronRight } from "@/components/icons";
import { TagInput, lineField, textAction } from "@/features/builder/controls";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SUGGESTED_ESCALATE = ["refund", "complaint", "speak to a person", "order status"];

type DayHours = { day: number; open: string; close: string };

/** One line for the collapsed hours row, grouping consecutive days with the same times. */
function hoursSummary(hours: DayHours[]): string {
  if (hours.length === 0) return "Closed every day";
  const sorted = [...hours].sort((a, b) => a.day - b.day);
  const first = sorted[0];
  if (sorted.length === 7 && sorted.every((h) => h.open === first.open && h.close === first.close)) {
    return `Every day ${first.open}–${first.close}`;
  }
  const groups: Array<{ from: number; to: number; open: string; close: string }> = [];
  for (const entry of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.to === entry.day - 1 && last.open === entry.open && last.close === entry.close) {
      last.to = entry.day;
    } else {
      groups.push({ from: entry.day, to: entry.day, open: entry.open, close: entry.close });
    }
  }
  return groups
    .map((group) => {
      const label =
        group.from === group.to
          ? DAYS[group.from - 1].slice(0, 3)
          : `${DAYS[group.from - 1].slice(0, 3)}–${DAYS[group.to - 1].slice(0, 3)}`;
      return `${label} ${group.open}–${group.close}`;
    })
    .join(" · ");
}

export function Rules() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  const updateRules = useMutation(api.bots.updateRules);

  const [avoidTopics, setAvoidTopics] = useState<string[]>([]);
  const [escalateOn, setEscalateOn] = useState<string[]>([]);
  const [afterHoursMessage, setAfterHoursMessage] = useState("");
  const [hours, setHours] = useState<DayHours[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data && !loaded) {
      setAvoidTopics(data.bot.rules.avoidTopics ?? []);
      setEscalateOn(data.bot.rules.escalateOn ?? []);
      setAfterHoursMessage(data.bot.rules.afterHoursMessage ?? "");
      setHours(data.bot.rules.businessHours ?? []);
      setLoaded(true);
    }
  }, [data, loaded]);

  if (data === undefined) return <Skeleton className="h-96 w-full" />;
  const canEdit = data.role !== "viewer";

  const toggleDay = (day: number) => {
    setHours((current) => {
      const existing = current.find((h) => h.day === day);
      if (existing) return current.filter((h) => h.day !== day);
      return [...current, { day, open: "09:00", close: "18:00" }].sort((a, b) => a.day - b.day);
    });
    setSaved(false);
  };

  const setDayTime = (day: number, field: "open" | "close", value: string) => {
    setHours((current) => current.map((h) => (h.day === day ? { ...h, [field]: value } : h)));
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateRules({
        botId: botId as never,
        avoidTopics,
        escalateOn,
        afterHoursMessage,
        businessHours: hours,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader botId={botId} botName={data.bot.name} title="Rules" />

      <div className="flex max-w-2xl flex-col gap-9">
        <div>
          <p className="text-[12px] font-medium text-[var(--text-2)]">Topics to avoid</p>
          <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
            The bot never answers these. It hands the chat to you instead.
          </p>
          <TagInput
            label="Topic to avoid"
            tags={avoidTopics}
            disabled={!canEdit}
            placeholder="e.g. medical advice"
            onChange={(next) => {
              setAvoidTopics(next);
              setSaved(false);
            }}
          />
        </div>

        <div>
          <p className="text-[12px] font-medium text-[var(--text-2)]">
            Hand off to a person when the message mentions
          </p>
          <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
            Any message with these words goes straight to your inbox.
          </p>
          <TagInput
            label="Escalate phrase"
            tags={escalateOn}
            disabled={!canEdit}
            placeholder="e.g. refund"
            suggestions={SUGGESTED_ESCALATE}
            onChange={(next) => {
              setEscalateOn(next);
              setSaved(false);
            }}
          />
        </div>

        <div>
          <p className="text-[12px] font-medium text-[var(--text-2)]">Business hours</p>
          <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
            Used to tell customers when the team is around.
          </p>
          <button
            type="button"
            onClick={() => setHoursOpen((value) => !value)}
            aria-expanded={hoursOpen}
            className={cn(
              "mt-3 flex w-full cursor-pointer items-center gap-2 border-0 border-b border-[var(--line)] bg-transparent px-0 py-2 text-left text-[13px] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{hoursSummary(hours)}</span>
            <ChevronRight
              size={14}
              aria-hidden="true"
              className={cn("shrink-0 transition-transform", hoursOpen && "rotate-90")}
            />
          </button>
          {hoursOpen && (
            <div className="mt-2 flex flex-col divide-y divide-[var(--line)]">
              {DAYS.map((label, index) => {
                const day = index + 1;
                const entry = hours.find((h) => h.day === day);
                return (
                  <div key={label} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                    <label className="flex min-h-[28px] min-w-[112px] cursor-pointer items-center gap-2.5 text-[14px] text-[var(--text-1)]">
                      <input
                        type="checkbox"
                        checked={Boolean(entry)}
                        disabled={!canEdit}
                        onChange={() => toggleDay(day)}
                        style={{ accentColor: "var(--ink)" }}
                        className="h-4 w-4"
                      />
                      {label}
                    </label>
                    {entry ? (
                      <div className="flex items-center gap-2 text-[13px]">
                        <input
                          type="time"
                          aria-label={`${label} opening time`}
                          value={entry.open}
                          disabled={!canEdit}
                          onChange={(e) => setDayTime(day, "open", e.target.value)}
                          className="h-8 rounded-full border-0 bg-[var(--bg-surface-2)] px-2.5 text-[var(--text-1)]"
                        />
                        <span className="text-[var(--text-3)]">to</span>
                        <input
                          type="time"
                          aria-label={`${label} closing time`}
                          value={entry.close}
                          disabled={!canEdit}
                          onChange={(e) => setDayTime(day, "close", e.target.value)}
                          className="h-8 rounded-full border-0 bg-[var(--bg-surface-2)] px-2.5 text-[var(--text-1)]"
                        />
                      </div>
                    ) : (
                      <span className="text-[12px] text-[var(--text-3)]">Closed</span>
                    )}
                  </div>
                );
              })}
              {canEdit && hours.some((h) => h.day === 1) && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const monday = hours.find((h) => h.day === 1);
                      if (!monday) return;
                      setHours((current) =>
                        [2, 3, 4, 5]
                          .reduce(
                            (next, day) =>
                              next.some((h) => h.day === day)
                                ? next.map((h) => (h.day === day ? { ...h, open: monday.open, close: monday.close } : h))
                                : [...next, { day, open: monday.open, close: monday.close }],
                            current,
                          )
                          .sort((a, b) => a.day - b.day),
                      );
                      setSaved(false);
                    }}
                    className={cn(textAction, "min-h-[32px] px-0 text-[12px] text-[var(--text-2)]")}
                  >
                    <ArrowLeft size={12} aria-hidden="true" className="rotate-90" />
                    Copy Monday to weekdays
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--text-2)]">After-hours message</span>
          <textarea
            rows={2}
            value={afterHoursMessage}
            disabled={!canEdit}
            onChange={(e) => {
              setAfterHoursMessage(e.target.value);
              setSaved(false);
            }}
            placeholder="We are closed right now. Leave your question and we will reply when we open."
            className={cn(lineField, "mt-2 resize-y pb-1.5 text-[15px] leading-6 disabled:cursor-not-allowed disabled:opacity-50")}
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!canEdit || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
          {saved && <span className="text-[13px] text-[var(--ok)]">Saved</span>}
          {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
          {error && (
            <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
              {error}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
