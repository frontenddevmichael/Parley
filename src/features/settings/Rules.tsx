import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft, ChevronRight, X } from "@/components/icons";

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
  const [avoidDraft, setAvoidDraft] = useState("");
  const [escalateDraft, setEscalateDraft] = useState("");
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

  const addTag = (value: string, list: string[], setList: (next: string[]) => void, setDraft: (v: string) => void) => {
    const parts = value
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;
    setList(Array.from(new Set([...list, ...parts])));
    setDraft("");
    setSaved(false);
  };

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
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Rules</h1>
        </div>
      </div>

      <section className="flex max-w-2xl flex-col gap-6 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
        <div>
          <p className="text-[14px] font-medium">Topics to avoid</p>
          <p className="text-[13px] text-[var(--text-3)]">The bot never answers these. It hands the chat to you instead.</p>
          <TagEditor
            label="Topic to avoid"
            tags={avoidTopics}
            draft={avoidDraft}
            disabled={!canEdit}
            placeholder="e.g. medical advice"
            onDraft={setAvoidDraft}
            onAdd={() => addTag(avoidDraft, avoidTopics, setAvoidTopics, setAvoidDraft)}
            onRemove={(tag) => {
              setAvoidTopics(avoidTopics.filter((t) => t !== tag));
              setSaved(false);
            }}
          />
        </div>

        <div>
          <p className="text-[14px] font-medium">Hand off to a person when the message mentions</p>
          <TagEditor
            label="Escalate phrase"
            tags={escalateOn}
            draft={escalateDraft}
            disabled={!canEdit}
            placeholder="e.g. refund"
            onDraft={setEscalateDraft}
            onAdd={() => addTag(escalateDraft, escalateOn, setEscalateOn, setEscalateDraft)}
            onRemove={(tag) => {
              setEscalateOn(escalateOn.filter((t) => t !== tag));
              setSaved(false);
            }}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTED_ESCALATE.filter((s) => !escalateOn.includes(s)).map((s) => (
              <button
                key={s}
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setEscalateOn([...escalateOn, s]);
                  setSaved(false);
                }}
                className="min-h-[30px] cursor-pointer rounded-full border-0 bg-[var(--bg-surface-2)] px-2.5 text-[12px] text-[var(--text-2)] disabled:cursor-not-allowed"
              >
                + {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[14px] font-medium">Business hours</p>
          <p className="text-[13px] text-[var(--text-3)]">Used to tell customers when the team is around.</p>
          <button
            type="button"
            onClick={() => setHoursOpen((value) => !value)}
            aria-expanded={hoursOpen}
            className="mt-2.5 flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 py-2 text-left text-[13px] text-[var(--text-2)] hover:text-[var(--text-1)]"
          >
            <span className="min-w-0 flex-1 truncate">{hoursSummary(hours)}</span>
            <ChevronRight
              size={14}
              aria-hidden="true"
              className={cn("shrink-0 transition-transform", hoursOpen && "rotate-90")}
            />
          </button>
          {hoursOpen && (
            <div className="mt-2 flex flex-col gap-1.5">
              {DAYS.map((label, index) => {
                const day = index + 1;
                const entry = hours.find((h) => h.day === day);
                return (
                  <div key={label} className="flex flex-wrap items-center gap-3 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 py-1.5">
                    <label className="flex min-w-[110px] items-center gap-2 text-[13px] font-medium">
                      <input type="checkbox" checked={Boolean(entry)} disabled={!canEdit} onChange={() => toggleDay(day)} />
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
                          className="h-8 rounded-[var(--r-xs)] border-0 bg-[var(--bg-surface)] px-2"
                        />
                        <span className="text-[var(--text-3)]">to</span>
                        <input
                          type="time"
                          aria-label={`${label} closing time`}
                          value={entry.close}
                          disabled={!canEdit}
                          onChange={(e) => setDayTime(day, "close", e.target.value)}
                          className="h-8 rounded-[var(--r-xs)] border-0 bg-[var(--bg-surface)] px-2"
                        />
                      </div>
                    ) : (
                      <span className="text-[13px] text-[var(--text-3)]">Closed</span>
                    )}
                  </div>
                );
              })}
              {canEdit && hours.some((h) => h.day === 1) && (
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
                  className="mt-1 w-fit cursor-pointer border-0 bg-transparent p-0 text-[12px] text-[var(--text-3)] underline underline-offset-2 hover:text-[var(--text-1)]"
                >
                  Copy Monday to weekdays
                </button>
              )}
            </div>
          )}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium">After-hours message</span>
          <textarea
            rows={3}
            value={afterHoursMessage}
            disabled={!canEdit}
            onChange={(e) => {
              setAfterHoursMessage(e.target.value);
              setSaved(false);
            }}
            placeholder="We are closed right now. Leave your question and we will reply when we open."
            className="resize-y rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!canEdit || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
          {saved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
          {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
          {error && (
            <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
              {error}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

function TagEditor({
  label,
  tags,
  draft,
  disabled,
  placeholder,
  onDraft,
  onAdd,
  onRemove,
}: {
  label: string;
  tags: string[];
  draft: string;
  disabled: boolean;
  placeholder: string;
  onDraft: (value: string) => void;
  onAdd: () => void;
  onRemove: (tag: string) => void;
}) {
  return (
    <div className="mt-2">
      {tags.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className={cn("inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[13px]")}>
              {tag}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${tag}`}
                  onClick={() => onRemove(tag)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[var(--text-3)]"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <div className="flex gap-2">
          <input
            aria-label={label}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                onAdd();
              }
            }}
            placeholder={placeholder}
            className="h-10 flex-1 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
          />
          <Button size="sm" variant="secondary" disabled={!draft.trim()} onClick={onAdd}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}
