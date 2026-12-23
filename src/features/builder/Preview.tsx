import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Loader } from "@/components/ui/Loader";
import { cn } from "@/lib/cn";
import { MessageSquare, Send } from "@/components/icons";
import {
  PROACTIVITY_SAMPLE,
  SAMPLE_QUESTION,
  TONE_SAMPLE,
  TONES,
  ruleMatch,
  safeAccent,
  type Draft,
} from "./draft";

export function Preview({
  botId,
  draft,
  confirmedFacts,
}: {
  botId: string;
  draft: Draft;
  confirmedFacts: number;
}) {
  const thread = useQuery(api.sandbox.thread, { botId: botId as never });
  const ask = useAction(api.sandbox.ask);
  const reset = useMutation(api.sandbox.reset);

  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const accent = safeAccent(draft.accent);
  const messages = thread?.messages ?? [];
  const name = draft.name.trim() || "Untitled bot";
  const toneLabel = TONES.find((item) => item.value === draft.tone)?.label ?? draft.tone;
  const sampleReply = [
    TONE_SAMPLE[draft.tone],
    PROACTIVITY_SAMPLE[draft.proactivity],
    draft.signoff.trim(),
  ]
    .filter(Boolean)
    .join(" ");

  const send = async () => {
    const text = question.trim();
    if (!text || busy) return;
    setError(null);
    setNotice(null);
    const hit = ruleMatch(text, { avoidTopics: draft.avoidTopics, escalateOn: draft.escalateOn });
    if (hit) {
      setQuestion("");
      setNotice(
        hit.kind === "escalate"
          ? `Your rules hand this chat to you: the message mentions “${hit.phrase}”.`
          : `Your rules hand this chat to you: “${hit.phrase}” is a topic to avoid.`,
      );
      return;
    }
    setBusy(true);
    setQuestion("");
    try {
      await ask({ botId: botId as never, question: text });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get an answer. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside aria-label="Live preview" className="relative">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
          <h2 className="text-[12px] font-medium text-[var(--text-2)]">Live preview</h2>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
              void reset({ botId: botId as never });
            }}
            className="cursor-pointer border-0 bg-transparent p-0 text-[12px] text-[var(--text-3)] transition-colors hover:text-[var(--text-1)]"
          >
            Reset chat
          </button>
        )}
      </div>

      <div className="flex flex-col overflow-hidden rounded-[26px] bg-[var(--bg-surface)] shadow-[var(--sh-stage)] ring-1 ring-[var(--line)]">
        <div className="flex items-center gap-3 px-4 py-3.5 text-white" style={{ background: accent }}>
          {draft.logoUrl ? (
            <img
              src={draft.logoUrl}
              alt=""
              className="h-9 w-9 rounded-full object-cover ring-1 ring-white/30"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-[14px] font-medium"
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium leading-5">{name}</span>
            <span className="block truncate text-[11px] leading-4 text-white/75">
              Answers from your confirmed facts
            </span>
          </span>
        </div>

        <div
          className="flex max-h-[320px] flex-col gap-2.5 overflow-y-auto px-4 py-4 lg:max-h-[360px]"
          aria-live="polite"
        >
          {draft.greeting.trim() && (
            <p className="max-w-[86%] self-start rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--text-1)]">
              {draft.greeting}
            </p>
          )}

          <div className="mt-1 flex flex-col items-end gap-1">
            <span className="pr-1 text-[10px] text-[var(--text-3)]">Sample question</span>
            <p className="max-w-[86%] rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--ink-text)]">
              {SAMPLE_QUESTION}
            </p>
          </div>
          <div className="flex flex-col items-start gap-1">
            <span className="pl-1 text-[10px] text-[var(--text-3)]">
              Sample reply · {toneLabel}
            </span>
            <p className="max-w-[92%] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--text-1)]">
              {sampleReply}
            </p>
          </div>

          {messages.map((message) => (
            <div
              key={message._id}
              className={cn(
                "flex flex-col gap-1",
                message.role === "customer" ? "items-end" : "items-start",
              )}
            >
              {message.role === "customer" ? (
                <p className="max-w-[86%] rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--ink-text)]">
                  {message.content}
                </p>
              ) : (
                <>
                  <div className="max-w-[92%] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--text-1)]">
                    {message.content}
                    {message.streaming && !message.content && (
                      <Loader variant="talk" size={14} label="Parley is typing" />
                    )}
                    {message.streaming && message.content && (
                      <span
                        className="ml-0.5 inline-block h-3.5 w-1 animate-pulse bg-[var(--accent)] align-middle"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {draft.showSources && message.facts.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {message.facts.map((fact) => (
                        <span
                          key={fact._id}
                          title={fact.statement}
                          className="max-w-full truncate rounded-full bg-[var(--bg-surface-2)] px-2 py-0.5 text-[10px] text-[var(--text-2)]"
                        >
                          {fact.statement}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        <form
          className="flex items-center gap-2 p-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label htmlFor="builder-preview-question" className="sr-only">
            Ask the bot a question
          </label>
          <input
            id="builder-preview-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask the bot a real question"
            disabled={busy}
            className="h-10 min-w-0 flex-1 rounded-full border-0 bg-[var(--bg-surface-2)] px-4 text-[13px] text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:bg-[var(--bg-surface-2)] focus:shadow-[var(--sh-focus)] focus:outline-none"
          />
          <button
            type="submit"
            aria-label={busy ? "Parley is answering" : "Send question"}
            disabled={busy || !question.trim()}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: accent }}
          >
            {busy ? (
              <Loader variant="talk" size={14} label="Parley is answering" />
            ) : (
              <Send size={15} aria-hidden="true" />
            )}
          </button>
        </form>
      </div>

      <div
        className={cn(
          "mt-4 flex flex-col gap-1",
          draft.position === "left" ? "items-start" : "items-end",
        )}
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 items-center justify-center rounded-full text-white shadow-[0_12px_28px_-10px_rgba(0,0,0,0.45)]"
          style={{ background: accent }}
        >
          <MessageSquare size={16} />
        </span>
        <span className="px-1 text-[10px] text-[var(--text-3)]">
          Launcher · {draft.position === "left" ? "Left" : "Right"}
        </span>
      </div>

      {busy && <p className="mt-3 px-1 text-[11px] text-[var(--text-3)]">Asking your bot…</p>}
      {notice && (
        <p
          role="status"
          className="mt-3 rounded-[var(--r-md)] bg-[var(--warn-soft)] px-3 py-2 text-[12px] leading-4 text-[var(--warn)]"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[12px] leading-4 text-[var(--danger)]"
        >
          {error}
        </p>
      )}
      {confirmedFacts === 0 && (
        <p className="mt-3 px-1 text-[11px] leading-4 text-[var(--text-3)]">
          No confirmed facts yet. Add knowledge, then ask a real question here.
        </p>
      )}
      <p className="mt-2 px-1 text-[11px] leading-4 text-[var(--text-3)]">
        Sample lines show tone and proactivity only. The box above asks the real bot, which uses
        only confirmed facts.
      </p>
    </aside>
  );
}
