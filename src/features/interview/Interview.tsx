import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft, Check, Microphone, Send, X } from "@/components/icons";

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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            aria-label="Back to knowledge"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Interview</h1>
        </div>
        <Link to={`/app/bots/${botId}/knowledge`}>
          <Button size="sm" variant="secondary">
            Finish for now
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_280px]">
        <div className="flex flex-col gap-3">
          <div className="flex min-h-[420px] flex-col gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            {visible.length === 0 && first && (
              <div className="flex flex-col gap-3">
                <div className="max-w-[85%] rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] leading-6">
                  {first.question}
                </div>
                <div className="flex flex-wrap gap-2">
                  {thread.starters
                    .filter((s) => s.category === first.category && s.question !== first.question)
                    .slice(0, 3)
                    .map((starter) => (
                      <ChipButton key={starter.question} label={starter.question} disabled={!canEdit || busy} onClick={() => void send(starter.question)} />
                    ))}
                </div>
              </div>
            )}
            <div className="flex flex-1 flex-col gap-3" aria-live="polite">
              {visible.map((message) => (
                <div key={message._id} className={cn("max-w-[85%] rounded-[var(--r-md)] px-3.5 py-2.5 text-[14px] leading-6", message.role === "owner" ? "self-end bg-[var(--ink)] text-[var(--ink-text)]" : "self-start bg-[var(--bg-surface-2)]")}>
                  {message.audioUrl && (
                    <audio controls src={message.audioUrl} aria-label="Voice answer" className="mb-1 block w-[220px] max-w-full" />
                  )}
                  {message.content}
                  {message.role === "parley" && message.chips.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {message.chips.map((chip) => (
                        <ChipButton key={chip} label={chip} disabled={!canEdit || busy} onClick={() => void send(chip)} />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!canEdit ? (
              <p className="text-[13px] text-[var(--text-3)]">Viewers can read only. Ask an editor to answer.</p>
            ) : (
              <form
                className="flex items-end gap-2 pt-3"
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
                  rows={2}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type your answer"
                  disabled={busy}
                  className="min-h-[44px] flex-1 resize-none rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
                />
                {canRecord && (
                  <button
                    type="button"
                    aria-label={recording ? "Stop recording answer" : "Record answer"}
                    title={recording ? "Stop recording" : "Voice answer"}
                    disabled={busy || voiceBusy}
                    onClick={() => void toggleRecording()}
                    className={cn(
                      "flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 disabled:opacity-50",
                      recording
                        ? "animate-pulse bg-[var(--danger)] text-[var(--bg-surface)]"
                        : "bg-[var(--bg-surface-2)] text-[var(--text-2)] hover:text-[var(--text-1)]",
                    )}
                  >
                    {voiceBusy ? <span className="text-[10px]">…</span> : recording ? <X size={15} aria-hidden="true" /> : <Microphone size={15} aria-hidden="true" />}
                  </button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!canEdit || busy || !lastParley?.category}
                  onClick={() =>
                    void skipTopic({
                      botId: botId as never,
                      category: (lastParley?.category ?? "other") as string,
                    })
                  }
                >
                  Skip
                </Button>
                <Button type="submit" aria-label="Send answer" disabled={busy || voiceBusy || recording || !text.trim()}>
                  <Send size={16} aria-hidden="true" />
                </Button>
              </form>
            )}
            {error && (
              <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                {error}
              </p>
            )}
          </div>
        </div>

        <aside className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Coverage</h2>
            <span className="tabular text-[12px] text-[var(--text-3)]">
              {coveredCount} of {coverageEntries.length}
            </span>
          </div>
          <div className="flex gap-1" aria-hidden="true">
            {coverageEntries.map(([category, covered]) => (
              <span
                key={category}
                className={cn("h-1.5 flex-1 rounded-full", covered ? "bg-[var(--ink)]" : "bg-[var(--bg-surface-2)]")}
              />
            ))}
          </div>
          <ul className="mt-1 flex flex-col gap-2">
            {coverageEntries.map(([category, covered]) => (
              <li key={category} className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full",
                      covered ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--bg-surface-2)] text-[var(--text-3)]",
                    )}
                    aria-hidden="true"
                  >
                    {covered && <Check size={12} strokeWidth={2.5} />}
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
      className="min-h-[36px] cursor-pointer rounded-full border-0 bg-[var(--bg-surface)] px-3 text-[13px] text-[var(--text-1)] shadow-[var(--sh-1)] hover:bg-[var(--bg-sunken)] disabled:opacity-50"
    >
      {label}
    </button>
  );
}
