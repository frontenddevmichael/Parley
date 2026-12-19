import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { motion } from "motion/react";
import { Check, X } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { BlurFade } from "@/components/motion/Reveal";

type UndoEntry = { factId: string; status: "pending" | "conflict" };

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
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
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
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[var(--bg-canvas)] px-5 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          <Check size={28} strokeWidth={2} aria-hidden="true" />
        </span>
        <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.02em]">
          {reviewedCount > 0 ? `${reviewedCount} facts reviewed` : "Nothing to review"}
        </h1>
        <p className="max-w-sm text-[15px] text-[var(--text-2)]">
          {reviewedCount > 0
            ? "Parley will use the confirmed facts when it answers customers."
            : "New facts appear here when Parley learns from a source."}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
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
    <BlurFade className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <header className="flex h-14 items-center justify-between px-4 shadow-[var(--sh-header)] md:px-6">
        <button
          type="button"
          onClick={() => navigate(`/app/bots/${botId}/knowledge`)}
          aria-label="Close review"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <span className="tabular text-[14px] font-medium" aria-live="polite">
          {reviewedCount + 1 > total ? total : reviewedCount + 1} of {total}
        </span>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" disabled={!canEdit || bulkBusy} onClick={() => void confirmHighConfidence()}>
            Confirm high confidence
          </Button>
        </div>
      </header>
      <div className="h-0.5 w-full bg-[var(--bg-surface-2)]">
        <div
          className="h-full bg-[var(--accent)] transition-all"
          style={{ width: `${total ? (reviewedCount / total) * 100 : 0}%` }}
        />
      </div>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="relative w-full max-w-[520px]">
          {cards[1] && (
            <div className="absolute inset-x-4 top-4 h-full rounded-[var(--r-lg)] bg-[var(--bg-surface)] opacity-60 shadow-[var(--sh-1)]" />
          )}
          {cards[2] && (
            <div className="absolute inset-x-8 top-8 h-full rounded-[var(--r-lg)] bg-[var(--bg-surface)] opacity-30 shadow-[var(--sh-1)]" />
          )}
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
            className="relative rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-6 shadow-[var(--sh-2)]"
            style={{
              borderLeft: dragX > 30 ? "3px solid var(--accent)" : dragX < -30 ? "3px solid var(--danger)" : undefined,
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={current.status === "conflict" ? "warn" : "neutral"}>{current.category}</Chip>
              {current.source && (
                <Chip>
                  {current.source.title}
                  {current.source.url ? " · website" : ""}
                </Chip>
              )}
              <Chip tone={confidenceLabel === "High" ? "accent" : "neutral"}>{confidenceLabel} confidence</Chip>
            </div>
            {editing ? (
              <div className="mt-4 flex flex-col gap-3">
                <textarea
                  aria-label="Edit statement"
                  rows={4}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] p-3 text-[17px] leading-6 text-[var(--text-1)] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
                />
                <select
                  aria-label="Category"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="h-11 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[14px]"
                >
                  {["pricing", "products", "delivery", "payments", "returns", "hours", "location", "contact", "policies", "other"].map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ),
                  )}
                </select>
                <div className="flex gap-2">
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
                <p className="mt-4 text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">{current.statement}</p>
                {current.evidence && (
                  <blockquote className="mt-4 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3.5 text-[14px] leading-6 text-[var(--text-2)]">
                    “{current.evidence}”
                  </blockquote>
                )}
              </>
            )}
          </motion.article>
        </div>
      </main>

      <footer className="flex flex-wrap items-center justify-center gap-3 px-4 pb-8">
        <Button
          variant="secondary"
          disabled={!canEdit || editing}
          onClick={() => void applyReject(current._id, current.status as "pending" | "conflict")}
        >
          Reject
        </Button>
        <Button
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
      <p className={cn("pb-4 text-center text-[12px] text-[var(--text-3)]")}>
        Keys: ← reject · → confirm · E edit · Z undo · Esc close
      </p>
    </BlurFade>
  );
}
