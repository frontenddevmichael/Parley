import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { INTENT_LABELS, LANGUAGE_LABELS, PERSONA_LABELS } from "../../../convex/lib/audience";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Loader } from "@/components/ui/Loader";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { Send, RotateCcw } from "@/components/icons";
import { lineField, textAction } from "@/features/builder/controls";

const PERSONAS = ["price-sensitive", "ready to buy", "support", "browsing"];
const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "pcm", label: "Pidgin" },
  { code: "yo", label: "Yoruba" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
];
const FACT_CATEGORIES = [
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

export function Sandbox() {
  const { botId } = useParams();
  const thread = useQuery(api.sandbox.thread, { botId: botId as never });
  const bot = useQuery(api.bots.get, { botId: botId as never });
  const cases = useQuery(api.sandbox.cases, { botId: botId as never });
  const ask = useAction(api.sandbox.ask);
  const reset = useMutation(api.sandbox.reset);
  const saveCase = useMutation(api.sandbox.saveCase);
  const deleteCase = useMutation(api.sandbox.deleteCase);
  const runCases = useAction(api.sandbox.runCases);
  const createManual = useMutation(api.facts.createManual);
  const updateRules = useMutation(api.bots.updateRules);

  const [question, setQuestion] = useState("");
  const [persona, setPersona] = useState(PERSONAS[0]);
  const [language, setLanguage] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrongOpen, setWrongOpen] = useState(false);
  const [newFact, setNewFact] = useState("");
  const [newFactCategory, setNewFactCategory] = useState("delivery");
  const [rulePhrase, setRulePhrase] = useState("");
  const [caseQuestion, setCaseQuestion] = useState("");
  const [caseContains, setCaseContains] = useState("");
  const [caseEscalate, setCaseEscalate] = useState(false);
  const [saveCaseOpen, setSaveCaseOpen] = useState(false);
  const [running, setRunning] = useState(false);

  const canEdit = bot?.role !== "viewer";
  const messages = thread?.messages ?? [];
  const lastBot = [...messages].reverse().find((m) => m.role === "bot");
  const lastCustomer = [...messages].reverse().find((m) => m.role === "customer");

  useEffect(() => {
    if (lastCustomer && !caseQuestion) setCaseQuestion(lastCustomer.content);
    if (lastCustomer && !rulePhrase) setRulePhrase(lastCustomer.content);
  }, [lastCustomer, caseQuestion, rulePhrase]);

  const send = async (text?: string) => {
    const value = (text ?? question).trim();
    if (!value || busy || !canEdit) return;
    setError(null);
    setBusy(true);
    if (!text) setQuestion("");
    try {
      await ask({ botId: botId as never, question: value, persona, language });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The sandbox could not answer.");
    } finally {
      setBusy(false);
    }
  };

  if (thread === undefined || bot === undefined) {
    return (
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const accent = /^#[0-9a-fA-F]{6}$/.test(bot.bot.widget.accent) ? bot.bot.widget.accent : "#0E8F63";

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader
        botId={botId}
        botName={bot.bot.name}
        title="Sandbox"
        actions={
          <button
            type="button"
            disabled={!canEdit || busy}
            onClick={() => void reset({ botId: botId as never })}
            className={textAction}
          >
            <RotateCcw size={14} aria-hidden="true" /> Reset
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="-mx-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-3)]">
              Persona
              <select
                aria-label="Persona"
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                className="h-8 cursor-pointer rounded-none border-0 border-b border-[var(--line)] bg-transparent pr-1 text-[13px] text-[var(--text-1)] focus:border-[var(--ink)] focus:outline-none"
              >
                {PERSONAS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-3)]">
              Language
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="h-8 cursor-pointer rounded-none border-0 border-b border-[var(--line)] bg-transparent pr-1 text-[13px] text-[var(--text-1)] focus:border-[var(--ink)] focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-[12px] text-[var(--text-3)]">Channel: Widget</span>
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-4 top-2 rounded-full blur-3xl"
              style={{
                background: `radial-gradient(58% 52% at 62% 36%, color-mix(in srgb, ${accent} 45%, transparent), transparent 72%)`,
              }}
            />
            <div className="relative flex min-h-[440px] flex-col overflow-hidden rounded-[26px] bg-[var(--bg-surface)] shadow-[var(--sh-stage)] ring-1 ring-[var(--line)]">
              <div className="flex flex-1 flex-col gap-2.5 px-4 py-5 md:px-5" aria-live="polite">
                {messages.length === 0 && (
                  <p className="m-auto max-w-[260px] text-center text-[13px] leading-5 text-[var(--text-3)]">
                    Play customer here. Ask what a real shopper would ask, and check the answer and
                    its sources.
                  </p>
                )}
                {messages.map((message) => (
                  <div
                    key={message._id}
                    className={cn(
                      "flex flex-col gap-1",
                      message.role === "customer" ? "items-end" : "items-start",
                    )}
                  >
                    {message.role === "customer" ? (
                      <p className="max-w-[86%] rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-3.5 py-2.5 text-[14px] leading-6 text-[var(--ink-text)]">
                        {message.content}
                      </p>
                    ) : (
                      <>
                        <div className="max-w-[92%] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] leading-6 text-[var(--text-1)]">
                          {message.content}
                          {message.streaming && !message.content && (
                            <Loader variant="talk" size={16} label="Parley is typing" />
                          )}
                          {message.streaming && message.content && (
                            <span
                              className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-[var(--accent)] align-middle"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        {message.facts.length > 0 && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            {message.facts.map((fact) => (
                              <Link
                                key={fact._id}
                                to={`/app/bots/${botId}/knowledge/f/${fact._id}`}
                                title={fact.statement}
                                className="text-[11px] text-[var(--text-3)] underline decoration-[var(--line)] underline-offset-2 hover:text-[var(--text-1)]"
                              >
                                Source
                              </Link>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>

              {!canEdit ? (
                <p className="border-t border-[var(--line)] px-4 py-4 text-[13px] text-[var(--text-3)] md:px-5">
                  Viewers can read only. Ask an editor to test answers.
                </p>
              ) : (
                <form
                  className="flex items-end gap-2 p-2.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send();
                  }}
                >
                  <label htmlFor="sandbox-question" className="sr-only">
                    Customer question
                  </label>
                  <textarea
                    id="sandbox-question"
                    rows={1}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder="How much is delivery to Ikeja?"
                    className="min-h-[44px] min-w-0 flex-1 resize-none rounded-[22px] border-0 bg-[var(--bg-surface-2)] px-4 py-2.5 text-[14px] leading-6 text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:bg-[var(--bg-surface-2)] focus:shadow-[var(--sh-focus)] focus:outline-none"
                    disabled={busy}
                  />
                  <button
                    type="submit"
                    aria-label={busy ? "Parley is answering" : "Send question"}
                    disabled={busy || !question.trim()}
                    className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--ink)] text-[var(--ink-text)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? (
                      <Loader variant="talk" size={16} label="Parley is answering" />
                    ) : (
                      <Send size={16} aria-hidden="true" />
                    )}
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

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canEdit || !lastCustomer}
              onClick={() => setSaveCaseOpen((v) => !v)}
            >
              Save as test case
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canEdit || !lastBot}
              onClick={() => setWrongOpen((v) => !v)}
            >
              Wrong?
            </Button>
          </div>

          {wrongOpen && lastBot && (
            <div className="flex flex-col gap-5 border-t border-[var(--line)] pt-5">
              <h2 className="text-[16px] font-medium">Fix this answer</h2>
              <div>
                <p className="text-[12px] font-medium text-[var(--text-2)]">Add a missing fact</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <input
                    aria-label="Missing fact"
                    className={cn(lineField, "h-10 min-w-[200px] flex-1 text-[15px]")}
                    placeholder="Delivery to Ikeja costs ₦3,000"
                    value={newFact}
                    onChange={(e) => setNewFact(e.target.value)}
                  />
                  <select
                    aria-label="Fact category"
                    value={newFactCategory}
                    onChange={(e) => setNewFactCategory(e.target.value)}
                    className="h-10 cursor-pointer rounded-none border-0 border-b border-[var(--line)] bg-transparent pr-1 text-[13px] text-[var(--text-1)] focus:border-[var(--ink)] focus:outline-none"
                  >
                    {FACT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!newFact.trim()}
                    className={textAction}
                    onClick={async () => {
                      await createManual({
                        botId: botId as never,
                        statement: newFact,
                        category: newFactCategory as never,
                      });
                      setNewFact("");
                    }}
                  >
                    Add fact
                  </button>
                </div>
              </div>
              <div>
                <p className="text-[12px] font-medium text-[var(--text-2)]">This should not be answered</p>
                <p className="mt-1 text-[12px] text-[var(--text-3)]">
                  Adds a phrase that always hands the chat to you.
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <input
                    aria-label="Escalate phrase"
                    value={rulePhrase}
                    onChange={(e) => setRulePhrase(e.target.value)}
                    className={cn(lineField, "h-10 min-w-0 flex-1 text-[15px]")}
                  />
                  <button
                    type="button"
                    disabled={!rulePhrase.trim()}
                    className={textAction}
                    onClick={async () => {
                      const rules = bot.bot.rules.escalateOn;
                      const next = Array.from(new Set([...rules, rulePhrase.trim().toLowerCase()]));
                      await updateRules({ botId: botId as never, escalateOn: next });
                      setRulePhrase("");
                    }}
                  >
                    Add rule
                  </button>
                </div>
              </div>
            </div>
          )}

          {saveCaseOpen && (
            <div className="flex flex-col gap-4 border-t border-[var(--line)] pt-5">
              <h2 className="text-[16px] font-medium">Save test case</h2>
              <input
                aria-label="Test question"
                value={caseQuestion}
                onChange={(e) => setCaseQuestion(e.target.value)}
                placeholder="Question"
                className={cn(lineField, "h-10 text-[15px]")}
              />
              <input
                aria-label="Answer must contain"
                value={caseContains}
                onChange={(e) => setCaseContains(e.target.value)}
                placeholder="Answer must contain (optional)"
                className={cn(lineField, "h-10 text-[15px]")}
              />
              <label className="flex items-center gap-2.5 text-[13px] text-[var(--text-2)]">
                <input
                  type="checkbox"
                  checked={caseEscalate}
                  onChange={(e) => setCaseEscalate(e.target.checked)}
                  style={{ accentColor: "var(--ink)" }}
                  className="h-4 w-4"
                />
                Expect handoff
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={!caseQuestion.trim()}
                  onClick={async () => {
                    await saveCase({
                      botId: botId as never,
                      question: caseQuestion,
                      expectContains: caseContains.trim() ? [caseContains.trim()] : [],
                      expectEscalation: caseEscalate,
                    });
                    setSaveCaseOpen(false);
                    setCaseContains("");
                    setCaseEscalate(false);
                  }}
                >
                  Save case
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSaveCaseOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-8 lg:sticky lg:top-24 lg:self-start">
          <section>
            <h2 className="text-[12px] font-medium text-[var(--text-2)]">Why this answer</h2>
            {lastBot?.meta ? (
              <dl className="m-0 mt-1 flex flex-col divide-y divide-[var(--line)] text-[13px]">
                <MetaRow label="Decision" value={<span className="capitalize">{lastBot.meta.decision ?? "—"}</span>} />
                <MetaRow label="Top match score" value={lastBot.meta.topScore?.toFixed(2) ?? "—"} tabular />
                <MetaRow
                  label="Latency"
                  value={lastBot.meta.latencyMs ? `${(lastBot.meta.latencyMs / 1000).toFixed(1)}s` : "—"}
                  tabular
                />
                <MetaRow
                  label="Tokens"
                  value={(lastBot.meta.inputTokens ?? 0) + (lastBot.meta.outputTokens ?? 0)}
                  tabular
                />
                {(lastBot.meta.persona ?? thread.conversation?.persona) && (
                  <MetaRow
                    label="Persona"
                    value={(() => {
                      const raw = lastBot.meta.persona ?? thread.conversation?.persona ?? "";
                      return raw === "unknown" ? "Not known yet" : (PERSONA_LABELS[raw] ?? raw);
                    })()}
                  />
                )}
                {lastBot.meta.intent && (
                  <MetaRow label="Intent" value={INTENT_LABELS[lastBot.meta.intent] ?? lastBot.meta.intent} />
                )}
                {(lastBot.meta.language ?? thread.conversation?.language) && (
                  <MetaRow
                    label="Language"
                    value={
                      LANGUAGE_LABELS[lastBot.meta.language ?? thread.conversation?.language ?? ""] ??
                      lastBot.meta.language ??
                      thread.conversation?.language ??
                      "—"
                    }
                  />
                )}
              </dl>
            ) : (
              <p className="mt-2 text-[13px] leading-5 text-[var(--text-3)]">
                Ask a question to see how Parley decided.
              </p>
            )}
            {lastBot && lastBot.facts.length > 0 && (
              <div className="mt-4">
                <p className="text-[12px] text-[var(--text-3)]">Facts used</p>
                <div className="mt-1.5 flex flex-col divide-y divide-[var(--line)]">
                  {lastBot.facts.map((fact) => (
                    <Link
                      key={fact._id}
                      to={`/app/bots/${botId}/knowledge/f/${fact._id}`}
                      className="py-2 text-[13px] leading-5 text-[var(--text-1)] no-underline transition-colors hover:text-[var(--text-2)]"
                    >
                      {fact.statement}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="border-t border-[var(--line)] pt-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-medium text-[var(--text-2)]">Test cases</h2>
              <button
                type="button"
                disabled={!canEdit || !cases || cases.length === 0 || running}
                onClick={async () => {
                  setRunning(true);
                  try {
                    await runCases({ botId: botId as never });
                  } finally {
                    setRunning(false);
                  }
                }}
                className={textAction}
              >
                {running ? "Running…" : "Run all"}
              </button>
            </div>
            {!cases || cases.length === 0 ? (
              <p className="mt-2 text-[13px] leading-5 text-[var(--text-3)]">
                Save a question after a chat to keep it as a regression check.
              </p>
            ) : (
              <ul className="m-0 mt-1 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {cases.map((item) => (
                  <li key={item._id} className="flex flex-col gap-1.5 py-3 text-[13px]">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 flex-1 text-[var(--text-1)]">{item.question}</span>
                      {item.lastResult ? (
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1.5 text-[12px]",
                            item.lastResult.passed ? "text-[var(--ok)]" : "text-[var(--danger)]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              item.lastResult.passed ? "bg-[var(--ok)]" : "bg-[var(--danger)]",
                            )}
                          />
                          {item.lastResult.passed ? "Pass" : "Fail"}
                        </span>
                      ) : null}
                    </div>
                    {item.lastResult && !item.lastResult.passed && (
                      <p className="text-[12px] leading-5 text-[var(--text-2)]">{item.lastResult.answer}</p>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void deleteCase({ caseId: item._id })}
                        className="w-fit cursor-pointer border-0 bg-transparent px-0 text-[12px] text-[var(--text-3)] underline decoration-[var(--line)] underline-offset-2 transition-colors hover:text-[var(--text-1)]"
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function MetaRow({
  label,
  value,
  tabular = false,
}: {
  label: string;
  value: ReactNode;
  tabular?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="text-[var(--text-2)]">{label}</dt>
      <dd className={cn("m-0 text-right text-[var(--text-1)]", tabular && "tabular")}>{value}</dd>
    </div>
  );
}
