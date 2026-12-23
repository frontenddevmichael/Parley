import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { motion } from "motion/react";
import { Check, X } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { BlurFade } from "@/components/motion/Reveal";
import { lineField } from "@/features/builder/controls";

type UndoEntry = { factId: string; status: "pending" | "conflict" };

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

export function ReviewDeck() {
  const { botId } = useParams();
  const navigate = useNavigate();
  const queue = useQuery(api.facts.reviewQueue, { botId: botId as never });
  const bot = useQuery(api.bots.get, { botId: botId as never });
  const confirmFact = useMutation(api.facts.confirm);
  const rejectFact = useMutation(api.facts.reject);
  const editFact = useMutation(api.facts.edit);
  const restoreFact = useMutation(api.facts.restore);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [editCategory, setEditCategory] = useState("other");
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [dragX, setDragX] = useState(0);
  const dragStart = useRef<number | null>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const wasEditing = useRef(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const cards = useMemo(() => queue ?? [], [queue]);
  const current = cards[0];
  const total = cards.length + reviewedCount;
  const canEdit = bot?.role !== "viewer";

  const applyConfirm = useCallback(
    async (factId: string, status: "pending" | "conflict") => {
      setUndoStack((stack) => [...stack, { factId, status }]);
      setReviewedCount((n) => n + 1);
      await confirmFact({ factId: factId as never });
    },
    [confirmFact],
  );

  const applyReject = useCallback(
    async (factId: string, status: "pending" | "conflict") => {
      setUndoStack((stack) => [...stack, { factId, status }]);
      setReviewedCount((n) => n + 1);
      await rejectFact({ factId: factId as never });
    },
    [rejectFact],
  );

  const undo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((stack) => stack.slice(0, -1));
    setReviewedCount((n) => Math.max(0, n - 1));
    setEditing(false);
    await restoreFact({ factId: last.factId as never, status: last.status });
  }, [undoStack, restoreFact]);

  useEffect(() => {
    if (editing) {
      const field = editRef.current;
      if (field) {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    } else if (wasEditing.current) {
      document.querySelector<HTMLButtonElement>("[data-review-edit]")?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) {
        if (event.key === "Escape") setEditing(false);
        return;
      }
      if (event.key === "ArrowRight" && current && canEdit) {
        event.preventDefault();
        void applyConfirm(current._id, current.status as "pending" | "conflict");
      } else if (event.key === "ArrowLeft" && current && canEdit) {
        event.preventDefault();
        void applyReject(current._id, current.status as "pending" | "conflict");
      } else if (event.key.toLowerCase() === "e" && current && canEdit && !editing) {
        event.preventDefault();
        setEditText(current.statement);
        setEditCategory(current.category);
        setEditing(true);
      } else if (event.key.toLowerCase() === "z" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        void undo();
      } else if (event.key === "Escape") {
        if (editing) setEditing(false);
        else navigate(`/app/bots/${botId}/knowledge`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, canEdit, editing, undo, navigate, botId, applyConfirm, applyReject]);

  if (queue === undefined) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Skeleton className="h-96 w-full max-w-[520px]" />
      </div>
    );
  }

  const confirmHighConfidence = async () => {
    if (!canEdit) return;
    setBulkBusy(true);
    try {
      const high = cards.filter((card) => (card.confidence ?? 1) >= 0.9 && card.status === "pending");
      for (const card of high) {
        await confirmFact({ factId: card._id as never });
        setReviewedCount((n) => n + 1);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  if (!current) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-2 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-1)]">
          <Check size={26} strokeWidth={2} aria-hidden="true" />
        </span>
        <h1 className="text-[32px] leading-[38px] font-semibold tracking-[-0.035em] md:text-[38px] md:leading-[44px]">
          {reviewedCount > 0 ? `${reviewedCount} facts reviewed` : "Nothing to review"}
        </h1>
        <p className="max-w-sm text-[14px] leading-6 text-[var(--text-2)]">
          {reviewedCount > 0
            ? "Parley will use the confirmed facts when it answers customers."
            : "New facts appear here when Parley learns from a source."}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Link to={`/app/bots/${botId}/sandbox`}>
            <Button variant="secondary">Test in sandbox</Button>
          </Link>
          <Link to={`/app/bots/${botId}/knowledge`}>
            <Button>Back to knowledge</Button>
          </Link>
        </div>
      </div>
    );
  }

  const confidenceLabel =
    (current.confidence ?? 0.5) >= 0.9 ? "High" : (current.confidence ?? 0.5) >= 0.6 ? "Medium" : "Low";

  return (
    <BlurFade className="flex min-h-[calc(100vh-11rem)] flex-col">
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/app/bots/${botId}/knowledge`)}
          aria-label="Close review"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[var(--text-2)] transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <span className="tabular text-[13px] font-medium text-[var(--text-2)]" aria-live="polite">
          {reviewedCount + 1 > total ? total : reviewedCount + 1} of {total}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={!canEdit || bulkBusy}
          onClick={() => void confirmHighConfidence()}
        >
          Confirm high confidence
        </Button>
      </header>
      <div className="mt-2 h-px w-full bg-[var(--line)]">
        <div
          className="h-px bg-[var(--ink)] transition-all"
          style={{ width: `${total ? (reviewedCount / total) * 100 : 0}%` }}
        />
      </div>

      <main className="flex flex-1 items-center justify-center px-1 py-10">
        <div className="relative w-full max-w-[580px]">
          <motion.article
            key={current._id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, x: dragX, rotate: dragX / 25 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            onPointerDown={(event) => {
              if (editing) return;
              dragStart.current = event.clientX;
              (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (dragStart.current === null || editing) return;
              setDragX(event.clientX - dragStart.current);
            }}
            onPointerUp={() => {
              if (editing) return;
              const delta = dragX;
              dragStart.current = null;
              setDragX(0);
              if (!canEdit) return;
              if (delta > 90) void applyConfirm(current._id, current.status as "pending" | "conflict");
              else if (delta < -90) void applyReject(current._id, current.status as "pending" | "conflict");
            }}
            className="relative"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[var(--text-3)]">
              <span className="rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[var(--text-2)]">
                {current.category}
              </span>
              {current.status === "conflict" && <span className="text-[var(--warn)]">Conflict</span>}
              {current.source && (
                <span className="truncate">
                  {current.source.title}
                  {current.source.url ? " · website" : ""}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    confidenceLabel === "High" ? "bg-[var(--ok)]" : "bg-[var(--text-3)]",
                  )}
                />
                {confidenceLabel} confidence
              </span>
            </div>
            {editing ? (
              <div className="mt-5 flex flex-col gap-4">
                <textarea
                  ref={editRef}
                  aria-label="Edit statement"
                  rows={4}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className={cn(lineField, "resize-y pb-2 text-[20px] leading-7")}
                />
                <select
                  aria-label="Category"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="h-11 w-fit cursor-pointer rounded-none border-0 border-b border-[var(--line)] bg-transparent pr-2 text-[14px] text-[var(--text-1)] focus:border-[var(--ink)] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!canEdit || !editText.trim()}
                    onClick={async () => {
                      await editFact({
                        factId: current._id as never,
                        statement: editText,
                        category: editCategory as never,
                      });
                      setEditing(false);
                      setReviewedCount((n) => n + 1);
                    }}
                  >
                    Save fact
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-5 text-[26px] leading-[34px] font-semibold tracking-[-0.025em] text-[var(--text-1)] md:text-[32px] md:leading-[40px]">
                  {current.statement}
                </p>
                {current.evidence && (
                  <blockquote className="m-0 mt-5 border-0 border-l border-[var(--line)] pl-4 text-[14px] leading-6 text-[var(--text-2)]">
                    “{current.evidence}”
                  </blockquote>
                )}
              </>
            )}
          </motion.article>
        </div>
      </main>

      <footer className="flex flex-wrap items-center justify-center gap-2 pb-6">
        <Button
          variant="secondary"
          disabled={!canEdit || editing}
          onClick={() => void applyReject(current._id, current.status as "pending" | "conflict")}
        >
          Reject
        </Button>
        <Button
          data-review-edit="true"
          variant="secondary"
          disabled={!canEdit || editing}
          onClick={() => {
            setEditText(current.statement);
            setEditCategory(current.category);
            setEditing(true);
          }}
        >
          Edit
        </Button>
        <Button
          disabled={!canEdit || editing}
          onClick={() => void applyConfirm(current._id, current.status as "pending" | "conflict")}
        >
          Confirm
        </Button>
        <Button variant="ghost" disabled={undoStack.length === 0} onClick={() => void undo()}>
          Undo
        </Button>
      </footer>
      <p className="pb-4 text-center text-[11px] text-[var(--text-3)]">
        Keys: ← reject · → confirm · E edit · Z undo · Esc close
      </p>
    </BlurFade>
  );
}
