import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { Check, Microphone, Send, X } from "@/components/icons";

const CATEGORY_LABELS: Record<string, string> = {
  pricing: "Pricing",
  delivery: "Delivery",
  returns: "Returns",
  hours: "Hours",
  location: "Location",
  contact: "Contact",
};

export function Interview() {
  const { botId } = useParams();
  const thread = useQuery(api.interview.thread, { botId: botId as never });
  const answer = useAction(api.interview.answer);
  const createVoiceUpload = useMutation(api.interview.createVoiceUpload);
  const answerVoice = useAction(api.interview.answerVoice);
  const skipTopic = useMutation(api.interview.skipTopic);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const canRecord = typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  const uploadVoice = async (blob: Blob, durationMs: number) => {
    if (blob.size === 0) {
      setError("That recording was empty. Try again.");
      return;
    }
    setVoiceBusy(true);
    setError(null);
    try {
      const { uploadUrl } = await createVoiceUpload({ botId: botId as never });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "content-type": blob.type || "audio/webm" },
        body: blob,
      });
      if (!response.ok) throw new Error("Could not upload the recording. Try again.");
      const uploaded = (await response.json()) as { storageId?: string };
      if (!uploaded.storageId) throw new Error("Could not upload the recording. Try again.");
      await answerVoice({ botId: botId as never, storageId: uploaded.storageId as never, durationMs });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The interview could not save that answer.");
    } finally {
      setVoiceBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (voiceBusy || busy || !canEdit) return;
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const candidates = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const mime = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? "";
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        setRecording(false);
        const durationMs = Date.now() - startedAtRef.current;
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mime || "audio/webm" });
        chunksRef.current = [];
        recorderRef.current = null;
        void uploadVoice(blob, durationMs);
      };
      recorder.start();
      startedAtRef.current = Date.now();
      setRecording(true);
      setError(null);
    } catch {
      setError("Microphone access was blocked. Allow it in your browser and try again.");
    }
  };

  const canEdit = thread?.role !== "viewer";
  const visible = thread ? [...thread.messages] : [];
  const first = thread?.firstQuestion ?? null;
  const lastParley = [...visible].reverse().find((m) => m.role === "parley");
  const coverageEntries = Object.entries(thread?.coverage ?? {});
  const coveredCount = coverageEntries.filter(([, covered]) => covered).length;

  const send = async (value?: string) => {
    const content = (value ?? text).trim();
    if (!content || busy || !canEdit) return;
    setError(null);
    setBusy(true);
    if (!value) setText("");
    try {
      await answer({ botId: botId as never, content });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The interview could not save that answer.");
    } finally {
      setBusy(false);
    }
  };

  if (thread === undefined) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader
        botId={botId}
        botName="Knowledge"
        title="Interview"
        actions={
          <Link
            to={`/app/bots/${botId}/knowledge`}
            className="inline-flex min-h-[40px] items-center px-1 text-[13px] font-medium text-[var(--text-1)] no-underline transition-opacity hover:opacity-70"
          >
            Finish for now
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div className="flex min-w-0 flex-col">
          <div className="flex min-h-[440px] flex-col overflow-hidden rounded-[26px] bg-[var(--bg-surface)] shadow-[var(--sh-stage)] ring-1 ring-[var(--line)]">
            <div className="flex flex-1 flex-col gap-3 px-4 py-5 md:px-5" aria-live="polite">
              {visible.length === 0 && first && (
                <div className="flex flex-col gap-3">
                  <div className="max-w-[88%] self-start rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] leading-6 text-[var(--text-1)]">
                    {first.question}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {thread.starters
                      .filter((s) => s.category === first.category && s.question !== first.question)
                      .slice(0, 3)
                      .map((starter) => (
                        <ChipButton
                          key={starter.question}
                          label={starter.question}
                          disabled={!canEdit || busy}
                          onClick={() => void send(starter.question)}
                        />
                      ))}
                  </div>
                </div>
              )}
              {visible.map((message) => (
                <div
                  key={message._id}
                  className={cn(
                    "max-w-[88%] rounded-[18px] px-3.5 py-2.5 text-[14px] leading-6",
                    message.role === "owner"
                      ? "self-end rounded-br-[6px] bg-[var(--ink)] text-[var(--ink-text)]"
                      : "self-start rounded-bl-[6px] bg-[var(--bg-surface-2)] text-[var(--text-1)]",
                  )}
                >
                  {message.audioUrl && (
                    <audio
                      controls
                      src={message.audioUrl}
                      aria-label="Voice answer"
                      className="mb-1 block w-[220px] max-w-full"
                    />
                  )}
                  {message.content}
                  {message.role === "parley" && message.chips.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {message.chips.map((chip) => (
                        <ChipButton
                          key={chip}
                          label={chip}
                          disabled={!canEdit || busy}
                          onClick={() => void send(chip)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!canEdit ? (
              <p className="border-t border-[var(--line)] px-4 py-4 text-[13px] text-[var(--text-3)] md:px-5">
                Viewers can read only. Ask an editor to answer.
              </p>
            ) : (
              <form
                className="flex flex-wrap items-end gap-2 p-2.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <label htmlFor="interview-answer" className="sr-only">
                  Your answer
                </label>
                <textarea
                  id="interview-answer"
                  rows={1}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type your answer"
                  disabled={busy}
                  className="min-h-[44px] min-w-[160px] flex-1 resize-none rounded-[22px] border-0 bg-[var(--bg-surface-2)] px-4 py-2.5 text-[14px] leading-6 text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:bg-[var(--bg-surface-2)] focus:shadow-[var(--sh-focus)] focus:outline-none"
                />
                {canRecord && (
                  <button
                    type="button"
                    aria-label={recording ? "Stop recording answer" : "Record answer"}
                    title={recording ? "Stop recording" : "Voice answer"}
                    disabled={busy || voiceBusy}
                    onClick={() => void toggleRecording()}
                    className={cn(
                      "flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      recording
                        ? "bg-[var(--danger)] text-[var(--ink-text)]"
                        : "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]",
                    )}
                  >
                    {voiceBusy ? (
                      <span className="text-[10px]">…</span>
                    ) : recording ? (
                      <X size={15} aria-hidden="true" />
                    ) : (
                      <Microphone size={15} aria-hidden="true" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canEdit || busy || !lastParley?.category}
                  onClick={() =>
                    void skipTopic({
                      botId: botId as never,
                      category: (lastParley?.category ?? "other") as string,
                    })
                  }
                  className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center border-0 bg-transparent px-2 text-[13px] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Skip
                </button>
                <button
                  type="submit"
                  aria-label="Send answer"
                  disabled={busy || voiceBusy || recording || !text.trim()}
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--ink)] text-[var(--ink-text)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send size={16} aria-hidden="true" />
                </button>
              </form>
            )}
            {error && (
              <p role="alert" className="px-4 pb-3 text-[13px] font-medium text-[var(--danger)] md:px-5">
                {error}
              </p>
            )}
          </div>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-medium text-[var(--text-2)]">Coverage</h2>
            <span className="tabular text-[12px] text-[var(--text-3)]">
              {coveredCount} of {coverageEntries.length}
            </span>
          </div>
          <div className="mt-2.5 flex gap-1" aria-hidden="true">
            {coverageEntries.map(([category, covered]) => (
              <span
                key={category}
                className={cn(
                  "h-1 flex-1 rounded-full",
                  covered ? "bg-[var(--ink)]" : "bg-[var(--bg-surface-2)]",
                )}
              />
            ))}
          </div>
          <ul className="m-0 mt-2 flex list-none flex-col divide-y divide-[var(--line)] p-0">
            {coverageEntries.map(([category, covered]) => (
              <li key={category} className="flex items-center justify-between gap-2 py-2.5 text-[13px]">
                <span className="flex items-center gap-2.5 text-[var(--text-1)]">
                  <span
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full",
                      covered ? "bg-[var(--ink)] text-[var(--ink-text)]" : "bg-[var(--bg-surface-2)] text-transparent",
                    )}
                    aria-hidden="true"
                  >
                    <Check size={11} strokeWidth={2.5} />
                  </span>
                  {CATEGORY_LABELS[category] ?? category}
                </span>
                <span className="text-[12px] text-[var(--text-3)]">{covered ? "Covered" : "Open"}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function ChipButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-[36px] cursor-pointer rounded-full border-0 bg-transparent px-3 text-left text-[13px] text-[var(--text-2)] transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {label}
    </button>
  );
}
