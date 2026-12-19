import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Check, Sparkles, X } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { BlurFade } from "@/components/motion/Reveal";

const TOOL_LABELS: Record<string, string> = {
  proposeAddFact: "Add fact",
  proposeEditFact: "Edit fact",
  proposeSetTone: "Set tone",
  proposeSetHours: "Set business hours",
  proposeAnswerUnanswered: "Answer unanswered question",
};

export function Ask() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const thread = useQuery(api.assistant.thread, workspaceId ? { workspaceId } : "skip");
  const unanswered = useQuery(api.unanswered.listByWorkspace, workspaceId ? { workspaceId } : "skip");
  const ask = useAction(api.assistant.ask);
  const applyAction = useMutation(api.assistant.applyAction);
  const dismissAction = useMutation(api.assistant.dismissAction);
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    const base = ["What did customers ask this week?"];
    if ((unanswered ?? []).length > 0) base.push("Why was the last handoff escalated?");
    base.push("Add a fact");
    return base;
  }, [unanswered]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [thread?.length, sending]);

  if (current === undefined) {
    return (
      <div className="mx-auto flex max-w-[720px] flex-col gap-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (current === null) {
    return (
      <Card>
        <p className="text-[15px] text-[var(--text-2)]">Sign in again to use Ask Parley.</p>
      </Card>
    );
  }

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    setActionError(null);
    setInput("");
    try {
      await ask({ workspaceId: current.workspace._id, message });
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Ask Parley could not answer that.";
      setError(raw.replace(/^Uncaught Error:\s*/i, ""));
      setInput(message);
    } finally {
      setSending(false);
    }
  };

  const handleApply = async (messageId: string) => {
    setBusyId(messageId);
    setActionError(null);
    try {
      await applyAction({ messageId: messageId as never });
      toast("Action applied and logged to the ledger");
    } catch (err) {
      setActionError(err instanceof Error ? err.message.replace(/^Uncaught Error:\s*/i, "") : "Could not apply this action.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (messageId: string) => {
    setBusyId(messageId);
    setActionError(null);
    try {
      await dismissAction({ messageId: messageId as never });
    } catch (err) {
      setActionError(err instanceof Error ? err.message.replace(/^Uncaught Error:\s*/i, "") : "Could not dismiss this action.");
    } finally {
      setBusyId(null);
    }
  };

  const isViewer = current.role === "viewer";

  return (
    <BlurFade className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-[720px] flex-col">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Ask Parley</h1>
          <p className="text-[13px] text-[var(--text-3)]">Answers from your real data. Changes wait for your Apply.</p>
        </div>
      </div>

      <div className="mt-5 flex flex-1 flex-col gap-3 overflow-y-auto pb-4">
        {(thread ?? []).length === 0 && !sending && (
          <Card className="mt-3">
            <h2 className="text-[15px] font-semibold">Start with a question</h2>
            <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">
              Ask what customers asked this week, why a chat escalated, or tell Parley to change a fact, tone, or your hours.
              Parley proposes a change first. You decide whether to apply it.
            </p>
          </Card>
        )}
        {(thread ?? []).map((msg) => {
          const action = msg.pendingAction;
          return (
            <div key={msg._id} className={cn("flex flex-col gap-2", msg.role === "user" ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[92%] whitespace-pre-wrap rounded-[var(--r-lg)] px-4 py-2.5 text-[14px] leading-6",
                  msg.role === "user"
                    ? "bg-[var(--ink)] text-[var(--ink-text)]"
                    : "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-1)]",
                )}
              >
                {msg.content}
              </div>
              {action && (
                <div className="w-full max-w-[440px] rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--sh-1)]">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-3)]">
                    {TOOL_LABELS[action.tool] ?? "Proposed action"}
                  </p>
                  <p className="mt-1 text-[14px] leading-5 text-[var(--text-1)]">{action.summary}</p>
                  {action.state === "proposed" ? (
                    <div className="mt-3 flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => void handleApply(msg._id)}
                        disabled={isViewer || busyId === msg._id}
                        title={isViewer ? "Ask an admin" : undefined}
                      >
                        <Check size={14} aria-hidden="true" />
                        {busyId === msg._id ? "Working…" : "Apply"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDismiss(msg._id)}
                        disabled={isViewer || busyId === msg._id}
                        title={isViewer ? "Ask an admin" : undefined}
                      >
                        <X size={14} aria-hidden="true" />
                        Dismiss
                      </Button>
                      {isViewer && <span className="text-[12px] text-[var(--text-3)]">Ask an admin</span>}
                    </div>
                  ) : (
                    <p className="mt-2 text-[12px] font-medium text-[var(--text-3)]">
                      {action.state === "applied" ? "Applied" : "Dismissed"}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {sending && (
          <div className="max-w-[80%] rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-4 py-3 text-[14px] text-[var(--text-3)] shadow-[var(--sh-1)]">
            Parley is reading your workspace…
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="sticky bottom-[84px] z-10 mt-2 rounded-[var(--r-lg)] bg-[var(--bg-canvas)] pb-2 md:bottom-4">
        {error && (
          <p role="alert" className="mb-2 rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] leading-5 text-[var(--text-1)] shadow-[var(--sh-1)]">
            {error}
          </p>
        )}
        {actionError && (
          <p role="alert" className="mb-2 rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] leading-5 text-[var(--text-1)] shadow-[var(--sh-1)]">
            {actionError}
          </p>
        )}
        <div className="mb-2 flex flex-wrap gap-2">
          {suggestions.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={sending}
              onClick={() => {
                if (chip === "Add a fact") {
                  setInput("Add a fact: ");
                } else {
                  void send(chip);
                }
              }}
              className="cursor-pointer rounded-full border-0 bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] text-[var(--text-2)] shadow-[var(--sh-1)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)] disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send(input);
          }}
          className="flex items-end gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-2 shadow-[var(--sh-1)]"
        >
          <label htmlFor="ask-input" className="sr-only">
            Message Ask Parley
          </label>
          <textarea
            id="ask-input"
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(input);
              }
            }}
            placeholder="Ask about your customers or propose a change"
            disabled={sending}
            className="max-h-32 min-h-[40px] flex-1 resize-none border-0 bg-transparent px-2.5 py-2 text-[14px] leading-5 text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none disabled:opacity-60"
          />
          <Button type="submit" size="sm" disabled={sending || !input.trim()}>
            {sending ? "Sending…" : "Send"}
          </Button>
        </form>
      </div>
    </BlurFade>
  );
}
