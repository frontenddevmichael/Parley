import { BlurFade } from "@/components/motion/Reveal";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatRelative } from "@/lib/format";

const CATEGORIES = [
  "pricing",
  "products",
  "delivery",
  "payments",
  "returns",
  "hours",
  "location",
  "contact",
  "policies",
  "other",
];

function suggestCategory(question: string): string {
  const q = question.toLowerCase();
  if (/(deliver|ship|dispatch|abuja|lagos|ikeja)/.test(q)) return "delivery";
  if (/(price|cost|how much|fee|charge)/.test(q)) return "pricing";
  if (/(return|refund|exchange)/.test(q)) return "returns";
  if (/(open|hour|close|time)/.test(q)) return "hours";
  if (/(pay|transfer|card|cash)/.test(q)) return "payments";
  if (/(where|location|address|shop)/.test(q)) return "location";
  if (/(call|whatsapp|phone|email|contact)/.test(q)) return "contact";
  if (/(policy|warranty|terms)/.test(q)) return "policies";
  return "other";
}

export function Unanswered() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const rows = useQuery(api.unanswered.listByWorkspace, workspaceId ? { workspaceId } : "skip");
  const answer = useMutation(api.unanswered.answer);
  const dismiss = useMutation(api.unanswered.dismiss);

  const [openId, setOpenId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [category, setCategory] = useState("other");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const canEdit = current?.role !== "viewer";

  const ordered = useMemo(() => {
    if (!rows) return [];
    return [...rows].sort((a, b) => b.count - a.count || b.createdAt - a.createdAt);
  }, [rows]);

  if (current === undefined || (workspaceId && rows === undefined)) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const expand = (id: string, question: string) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    setAnswerText("");
    setCategory(suggestCategory(question));
    setError(null);
  };

  const save = async (id: string) => {
    if (!answerText.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await answer({ questionId: id as never, answer: answerText, category: category as never });
      setOpenId(null);
      setAnswerText("");
      setToast("Added to knowledge");
      window.setTimeout(() => setToast(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that answer.");
    } finally {
      setBusy(false);
    }
  };

  const dismissOne = async (id: string) => {
    setError(null);
    try {
      await dismiss({ questionId: id as never });
      setSelected((list) => list.filter((s) => s !== id));
      if (openId === id) setOpenId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not dismiss that question.");
    }
  };

  return (
    <BlurFade className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Unanswered</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Questions Parley could not answer. Answer once and it becomes knowledge.
          </p>
        </div>
        {selected.length > 0 && canEdit && (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              for (const id of selected) await dismissOne(id);
              setSelected([]);
            }}
          >
            Dismiss {selected.length} selected
          </Button>
        )}
      </div>

      {toast && (
        <div role="status" className="rounded-[var(--r-md)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
          {toast}
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      {ordered.length === 0 ? (
        <div className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--sh-1)]">
          <p className="text-[14px] leading-6 text-[var(--text-3)]">
            Nothing waiting. When Parley can&apos;t answer, it&apos;ll show up here.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {ordered.map((row) => (
            <li key={row._id} className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">
              <div className="flex items-start gap-3 p-4">
                {canEdit && (
                  <input
                    type="checkbox"
                    aria-label={`Select question: ${row.question}`}
                    className="mt-1.5"
                    checked={selected.includes(row._id)}
                    onChange={(e) =>
                      setSelected((list) => (e.target.checked ? [...list, row._id] : list.filter((id) => id !== row._id)))
                    }
                  />
                )}
                <button
                  type="button"
                  onClick={() => expand(row._id, row.question)}
                  aria-expanded={openId === row._id}
                  className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-medium leading-6">{row.question}</span>
                    <Chip tone={row.count > 1 ? "warn" : "neutral"}>Asked {row.count} times</Chip>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-3)]">
                    <span>{row.botName}</span>
                    <span>·</span>
                    <span>{formatRelative(row.createdAt)}</span>
                  </span>
                </button>
              </div>

              {openId === row._id && (
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="text-[var(--text-2)]">Example conversation:</span>
                    <Link to={`/app/inbox/${row.conversationId}`} className="text-[var(--accent)] underline underline-offset-2">
                      Open chat
                    </Link>
                  </div>
                  {!canEdit ? (
                    <p className="text-[13px] text-[var(--text-3)]">Viewers can read only. Ask an editor to answer.</p>
                  ) : (
                    <>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-[13px] font-medium">Your answer</span>
                        <textarea
                          rows={3}
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          placeholder="Type the answer Parley should give next time."
                          disabled={busy}
                          className="resize-y rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
                        />
                      </label>
                      <label className="flex max-w-[220px] flex-col gap-1.5">
                        <span className="text-[13px] font-medium">Category</span>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          disabled={busy}
                          className="h-10 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px]"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button disabled={busy || !answerText.trim()} onClick={() => void save(row._id)}>
                          {busy ? "Saving…" : "Save answer"}
                        </Button>
                        <Button variant="secondary" disabled={busy} onClick={() => void dismissOne(row._id)}>
                          Dismiss
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </BlurFade>
  );
}
