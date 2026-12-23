import { useEffect, useRef, useState } from "react";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Id } from "../../../convex/_generated/dataModel";
import { Check, ChevronRight, Clock, Microphone, Plus, X } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { Loader } from "@/components/ui/Loader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { friendlyError } from "@/lib/errors";

const TOOL_LABELS: Record<string, string> = {
  proposeAddFact: "Add fact",
  proposeEditFact: "Edit fact",
  proposeSetTone: "Set tone",
  proposeSetHours: "Set business hours",
  proposeAnswerUnanswered: "Answer unanswered question",
};

function relativeTime(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/**
 * Ask Parley as a collapsible dock in the bottom-right corner instead of a page.
 * Collapsed it is a launcher pill (hidden on mobile, where the bottom bar has an
 * Ask tab); open it is a small non-modal window above the page.
 */
export function AskDock({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isAuthenticated } = useConvexAuth();
  const current = useQuery(api.workspaces.current, isAuthenticated ? {} : "skip");
  const workspaceId = current?.workspace._id;
  const [activeThreadId, setActiveThreadId] = useState<Id<"assistantThreads"> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const thread = useQuery(
    api.assistant.thread,
    workspaceId ? { workspaceId, ...(activeThreadId ? { threadId: activeThreadId } : {}) } : "skip",
  );
  const threads = useQuery(api.assistant.threads, workspaceId ? { workspaceId } : "skip");
  const ask = useAction(api.assistant.ask);
  const createThread = useMutation(api.assistant.newThread);
  const generateVoiceUpload = useMutation(api.assistant.generateVoiceUpload);
  const transcribe = useAction(api.assistant.transcribe);
  const applyAction = useMutation(api.assistant.applyAction);
  const dismissAction = useMutation(api.assistant.dismissAction);
  const { toast } = useToast();
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [thread?.length, sending]);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 60);
  }, [open]);

  useEffect(() => () => recorderRef.current?.stop(), []);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending || !workspaceId) return;
    setSending(true);
    setError(null);
    setActionError(null);
    setInput("");
    try {
      const result = await ask({
        workspaceId,
        message,
        ...(activeThreadId ? { threadId: activeThreadId } : {}),
      });
      if (!activeThreadId) setActiveThreadId(result.threadId);
    } catch (err) {
      setError(friendlyError(err, "Ask Parley could not answer that."));
      setInput(message);
    } finally {
      setSending(false);
    }
  };

  const startNewChat = async () => {
    if (!workspaceId) return;
    const id = await createThread({ workspaceId });
    setActiveThreadId(id);
    setHistoryOpen(false);
    setError(null);
    inputRef.current?.focus();
  };

  const startRecording = async () => {
    if (!workspaceId || recording || transcribing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(
        (candidate) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(candidate),
      );
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size === 0) return;
        setTranscribing(true);
        setError(null);
        try {
          const uploadUrl = await generateVoiceUpload({ workspaceId });
          const response = await fetch(uploadUrl, {
            method: "POST",
            headers: { "Content-Type": blob.type },
            body: blob,
          });
          if (!response.ok) throw new Error("Could not upload the recording.");
          const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
          const text = await transcribe({ workspaceId, storageId });
          if (text.trim()) {
            setInput((value) => (value.trim() ? `${value.trim()} ${text.trim()}` : text.trim()));
          } else {
            setError("I could not hear anything in that recording.");
          }
        } catch (err) {
          setError(friendlyError(err, "Voice input failed."));
        } finally {
          setTranscribing(false);
          inputRef.current?.focus();
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      setError("Microphone access was blocked. Allow it in the browser and try again.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
  };

  const handleApply = async (messageId: string) => {
    setBusyId(messageId);
    setActionError(null);
    try {
      await applyAction({ messageId: messageId as never });
      toast("Action applied and logged to the ledger");
    } catch (err) {
      setActionError(friendlyError(err, "Could not apply this action."));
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
      setActionError(friendlyError(err, "Could not dismiss this action."));
    } finally {
      setBusyId(null);
    }
  };

  const isViewer = current?.role === "viewer";
  const reduceMotion = useReducedMotion();
  const enter = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 10, scale: 0.98, filter: "blur(6px)" },
        animate: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" },
        exit: { opacity: 0, y: 8, scale: 0.98, filter: "blur(6px)" },
      };
  const transition = { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] as const };
  const iconButton =
    "cursor-pointer rounded-[var(--r-xs)] border-0 bg-transparent p-1.5 text-[var(--text-3)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]";

  return (
    <AnimatePresence initial={false}>
      {!open ? (
        <motion.button
          key="ask-launcher"
          type="button"
          onClick={() => onOpenChange(true)}
          {...enter}
          transition={transition}
          whileHover={reduceMotion ? undefined : { y: -2 }}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          className="fixed bottom-5 right-5 z-40 hidden cursor-pointer items-center gap-2 rounded-full bg-[var(--ink)] py-2 pl-2.5 pr-3.5 text-[13px] font-medium text-[var(--ink-text)] md:flex"
        >
          <Logo size={14} />
          Ask Parley
        </motion.button>
      ) : (
        <motion.section
          key="ask-panel"
          {...enter}
          transition={transition}
          role="dialog"
          aria-label="Ask Parley"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            if (historyOpen) setHistoryOpen(false);
            else onOpenChange(false);
          }}
          className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex h-[min(72vh,560px)] flex-col overflow-hidden rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-dock)] md:inset-x-auto md:bottom-5 md:right-5 md:h-[min(560px,calc(100vh-7rem))] md:w-[380px]"
        >
          <header className="flex shrink-0 items-center gap-0.5 px-2 pt-2">
            <button type="button" onClick={() => void startNewChat()} aria-label="New chat" title="New chat" className={iconButton}>
              <Plus size={16} aria-hidden="true" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setHistoryOpen((value) => !value)}
                aria-label="Chat history"
                title="Chat history"
                aria-expanded={historyOpen}
                aria-haspopup="menu"
                className={cn(iconButton, historyOpen && "bg-[var(--bg-surface-2)] text-[var(--text-1)]")}
              >
                <Clock size={16} aria-hidden="true" />
              </button>
              {historyOpen && (
                <div
                  role="menu"
                  aria-label="Chat history"
                  className="absolute left-0 top-full z-10 mt-1 max-h-64 w-60 overflow-y-auto rounded-[var(--r-md)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--sh-dock)]"
                >
                  <p className="px-2 py-1 text-[10px] tracking-[0.08em] text-[var(--text-3)] uppercase">Recent chats</p>
                  {(threads ?? []).length === 0 ? (
                    <p className="px-2 py-2 text-[12px] text-[var(--text-3)]">No chats yet.</p>
                  ) : (
                    (threads ?? []).map((item) => (
                      <button
                        key={item._id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActiveThreadId(item._id);
                          setHistoryOpen(false);
                        }}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-xs)] border-0 bg-transparent px-2 py-1.5 text-left text-[12px] hover:bg-[var(--bg-surface-2)]",
                          item._id === activeThreadId
                            ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]"
                            : "text-[var(--text-2)]",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{item.title}</span>
                        <span className="tabular shrink-0 text-[10px] text-[var(--text-3)]">{relativeTime(item.updatedAt)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Collapse Ask Parley"
              className={cn(iconButton, "ml-auto")}
            >
              <ChevronRight size={16} className="rotate-90" aria-hidden="true" />
            </button>
          </header>

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-2">
            {current === undefined ? (
              <div className="flex flex-col gap-2 pt-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-10 w-2/3" />
              </div>
            ) : current === null ? (
              <p className="pt-2 text-[13px] text-[var(--text-2)]">Sign in again to use Ask Parley.</p>
            ) : (
              <>
                {(thread ?? []).length === 0 && !sending && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
                    <Logo size={36} className="text-[var(--text-1)]" />
                    <p className="text-[15px] font-medium tracking-[-0.01em]">Ask Parley</p>
                  </div>
                )}
                {(thread ?? []).map((msg) => {
                  const action = msg.pendingAction;
                  return (
                    <div key={msg._id} className={cn("flex flex-col gap-2", msg.role === "user" ? "items-end" : "items-start")}>
                      <div
                        className={cn(
                          "max-w-[92%] whitespace-pre-wrap rounded-[var(--r-md)] px-3 py-2 text-[13px] leading-5",
                          msg.role === "user"
                            ? "bg-[var(--ink)] text-[var(--ink-text)]"
                            : "bg-[var(--bg-surface-2)] text-[var(--text-1)]",
                        )}
                      >
                        {msg.content}
                      </div>
                      {action && (
                        <div className="w-full rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] p-3">
                          <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-3)]">
                            {TOOL_LABELS[action.tool] ?? "Proposed action"}
                          </p>
                          <p className="mt-1 text-[13px] leading-5 text-[var(--text-1)]">{action.summary}</p>
                          {action.state === "proposed" ? (
                            <div className="mt-2 flex items-center gap-2">
                              <Button
                                size="sm"
                                onClick={() => void handleApply(msg._id)}
                                disabled={isViewer || busyId === msg._id}
                                title={isViewer ? "Ask an admin" : undefined}
                              >
                                <Check size={13} aria-hidden="true" />
                                {busyId === msg._id ? "Working…" : "Apply"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleDismiss(msg._id)}
                                disabled={isViewer || busyId === msg._id}
                                title={isViewer ? "Ask an admin" : undefined}
                              >
                                <X size={13} aria-hidden="true" />
                                Dismiss
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-1.5 text-[11px] font-medium text-[var(--text-3)]">
                              {action.state === "applied" ? "Applied" : "Dismissed"}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {sending && (
                  <div className="max-w-[80%] rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2 text-[13px] text-[var(--text-3)]">
                    Parley is reading your workspace…
                  </div>
                )}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="shrink-0 px-3 pb-3 pt-1">
            {error && (
              <p role="alert" className="mb-2 rounded-[var(--r-xs)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-[12px] leading-4 text-[var(--danger)]">
                {error}
              </p>
            )}
            {actionError && (
              <p role="alert" className="mb-2 rounded-[var(--r-xs)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-[12px] leading-4 text-[var(--danger)]">
                {actionError}
              </p>
            )}
            {transcribing && <p className="mb-2 text-[11px] text-[var(--text-3)]">Transcribing your recording…</p>}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void send(input);
              }}
              className="flex items-end gap-1 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-1.5"
            >
              <label htmlFor="ask-dock-input" className="sr-only">
                Message Ask Parley
              </label>
              <textarea
                id="ask-dock-input"
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send(input);
                  }
                }}
                placeholder={recording ? "Listening…" : "Ask or propose a change"}
                disabled={sending}
                className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-[13px] leading-5 text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus-visible:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={recording ? stopRecording : () => void startRecording()}
                aria-label={recording ? "Stop recording" : "Record a voice message"}
                title={recording ? "Stop recording" : "Voice message"}
                disabled={transcribing || sending}
                className={cn(
                  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 disabled:opacity-50",
                  recording
                    ? "animate-pulse bg-[var(--danger)] text-[var(--bg-surface)]"
                    : "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-1)]",
                )}
              >
                {recording ? <X size={15} aria-hidden="true" /> : <Microphone size={15} aria-hidden="true" />}
              </button>
              <Button type="submit" size="sm" disabled={sending || !input.trim()} aria-label={sending ? "Sending" : "Send"}>
                {sending ? <Loader variant="talk" size={16} label="Sending" /> : "Send"}
              </Button>
            </form>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
