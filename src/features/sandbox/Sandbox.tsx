import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { INTENT_LABELS, LANGUAGE_LABELS, PERSONA_LABELS } from "../../../convex/lib/audience";
import { Button } from "@/components/ui/Button";
import { Loader } from "@/components/ui/Loader";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { BlurFade } from "@/components/motion/Reveal";
import { ArrowLeft, Send, RotateCcw } from "@/components/icons";

const PERSONAS = ["price-sensitive", "ready to buy", "support", "browsing"];
const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "pcm", label: "Pidgin" },
  { code: "yo", label: "Yoruba" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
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
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <BlurFade className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            aria-label="Back to knowledge"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <div>
            <p className="text-[13px] text-[var(--text-3)]">{bot.bot.name}</p>
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Sandbox</h1>
          </div>
        </div>
        <Button size="sm" variant="secondary" disabled={!canEdit || busy} onClick={() => void reset({ botId: botId as never })}>
          <RotateCcw size={14} aria-hidden="true" /> Reset
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Persona"
              value={persona}
              onChange={(e) => setPersona(e.target.value)}
              className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[13px]"
            >
              {PERSONAS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[13px]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <span className="flex h-9 items-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[13px] text-[var(--text-2)]">
              Channel: Widget
            </span>
          </div>

          <div className="flex min-h-[420px] flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            {messages.length === 0 && (
              <p className="m-auto max-w-sm text-center text-[14px] text-[var(--text-3)]">
                Play customer here. Ask what a real shopper would ask, and check the answer and its sources.
              </p>
            )}
            <div className="flex flex-1 flex-col gap-3" aria-live="polite">
              {messages.map((message) => (
                <div key={message._id} className={cn("flex flex-col gap-1.5", message.role === "customer" ? "items-start" : "items-start")}>
                  {message.role === "customer" ? (
                    <div className="max-w-[85%] rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] leading-6">
                      {message.content}
                    </div>
                  ) : (
                    <div className="max-w-[90%]">
                      <div className="rounded-[var(--r-md)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[14px] leading-6 shadow-[var(--sh-1)]">
                        {message.content}
                        {message.streaming && !message.content && (
                          <Loader variant="talk" size={16} label="Parley is typing" />
                        )}
                        {message.streaming && message.content && (
                          <span className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-[var(--accent)] align-middle" aria-hidden="true" />
                        )}
                      </div>
                      {message.facts.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {message.facts.map((fact) => (
                            <Link key={fact._id} to={`/app/bots/${botId}/knowledge/f/${fact._id}`}>
                              <Chip tone="accent">Source</Chip>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!canEdit ? (
              <p className="text-[13px] text-[var(--text-3)]">Viewers can read only. Ask an editor to test answers.</p>
            ) : (
              <form
                className="flex items-end gap-2 pt-3"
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
                  className="min-h-[44px] flex-1 resize-none rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
                  disabled={busy}
                />
                <Button type="submit" aria-label={busy ? "Parley is answering" : "Send question"} disabled={busy || !question.trim()}>
                  {busy ? <Loader variant="talk" size={16} label="Parley is answering" /> : <Send size={16} aria-hidden="true" />}
                </Button>
              </form>
            )}
            {error && (
              <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={!canEdit || !lastCustomer} onClick={() => setSaveCaseOpen((v) => !v)}>
              Save as test case
            </Button>
            <Button size="sm" variant="secondary" disabled={!canEdit || !lastBot} onClick={() => setWrongOpen((v) => !v)}>
              Wrong?
            </Button>
          </div>

          {wrongOpen && lastBot && (
            <div className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
              <h2 className="text-[15px] font-semibold">Fix this answer</h2>
              <div className="mt-3 flex flex-col gap-4">
                <div>
                  <p className="text-[13px] font-medium text-[var(--text-2)]">Add a missing fact</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <Input
                      aria-label="Missing fact"
                      className="min-w-[220px] flex-1"
                      placeholder="Delivery to Ikeja costs ₦3,000"
                      value={newFact}
                      onChange={(e) => setNewFact(e.target.value)}
                    />
                    <select
                      aria-label="Fact category"
                      value={newFactCategory}
                      onChange={(e) => setNewFactCategory(e.target.value)}
                      className="h-11 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[14px]"
                    >
                      {["pricing", "products", "delivery", "payments", "returns", "hours", "location", "contact", "policies", "other"].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="md"
                      disabled={!newFact.trim()}
                      onClick={async () => {
                        await createManual({ botId: botId as never, statement: newFact, category: newFactCategory as never });
                        setNewFact("");
                      }}
                    >
                      Add fact
                    </Button>
                  </div>
                </div>
                <div>
                  <p className="text-[13px] font-medium text-[var(--text-2)]">This should not be answered</p>
                  <p className="text-[12px] text-[var(--text-3)]">Adds a phrase that always hands the chat to you.</p>
                  <div className="mt-1.5 flex gap-2">
                    <Input aria-label="Escalate phrase" value={rulePhrase} onChange={(e) => setRulePhrase(e.target.value)} />
                    <Button
                      size="md"
                      variant="secondary"
                      disabled={!rulePhrase.trim()}
                      onClick={async () => {
                        const rules = bot.bot.rules.escalateOn;
                        const next = Array.from(new Set([...rules, rulePhrase.trim().toLowerCase()]));
                        await updateRules({ botId: botId as never, escalateOn: next });
                        setRulePhrase("");
                      }}
                    >
                      Add rule
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {saveCaseOpen && (
            <div className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
              <h2 className="text-[15px] font-semibold">Save test case</h2>
              <div className="mt-3 flex flex-col gap-2.5">
                <Input aria-label="Test question" value={caseQuestion} onChange={(e) => setCaseQuestion(e.target.value)} placeholder="Question" />
                <Input aria-label="Answer must contain" value={caseContains} onChange={(e) => setCaseContains(e.target.value)} placeholder="Answer must contain (optional)" />
                <label className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={caseEscalate} onChange={(e) => setCaseEscalate(e.target.checked)} />
                  Expect handoff
                </label>
                <div className="flex gap-2">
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
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            <h2 className="text-[15px] font-semibold">Why this answer</h2>
            {lastBot?.meta ? (
              <dl className="mt-3 flex flex-col gap-2 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-2)]">Decision</dt>
                  <dd className="font-medium capitalize">{lastBot.meta.decision ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-2)]">Top match score</dt>
                  <dd className="tabular font-medium">{lastBot.meta.topScore?.toFixed(2) ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-2)]">Latency</dt>
                  <dd className="tabular font-medium">{lastBot.meta.latencyMs ? `${(lastBot.meta.latencyMs / 1000).toFixed(1)}s` : "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-2)]">Tokens</dt>
                  <dd className="tabular font-medium">
                    {(lastBot.meta.inputTokens ?? 0) + (lastBot.meta.outputTokens ?? 0)}
                  </dd>
                </div>
                {(lastBot.meta.persona ?? thread.conversation?.persona) && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[var(--text-2)]">Persona</dt>
                    <dd className="font-medium">
                      {(() => {
                        const raw = lastBot.meta.persona ?? thread.conversation?.persona ?? "";
                        return raw === "unknown" ? "Not known yet" : (PERSONA_LABELS[raw] ?? raw);
                      })()}
                    </dd>
                  </div>
                )}
                {lastBot.meta.intent && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[var(--text-2)]">Intent</dt>
                    <dd className="font-medium">{INTENT_LABELS[lastBot.meta.intent] ?? lastBot.meta.intent}</dd>
                  </div>
                )}
                {(lastBot.meta.language ?? thread.conversation?.language) && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[var(--text-2)]">Language</dt>
                    <dd className="font-medium">
                      {LANGUAGE_LABELS[lastBot.meta.language ?? thread.conversation?.language ?? ""] ??
                        lastBot.meta.language ??
                        thread.conversation?.language}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-2 text-[13px] text-[var(--text-3)]">Ask a question to see how Parley decided.</p>
            )}
            {lastBot && lastBot.facts.length > 0 && (
              <div className="mt-4">
                <p className="text-[12px] font-medium text-[var(--text-3)]">Facts used</p>
                <div className="mt-2 flex flex-col gap-2">
                  {lastBot.facts.map((fact) => (
                    <Link
                      key={fact._id}
                      to={`/app/bots/${botId}/knowledge/f/${fact._id}`}
                      className="rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2.5 py-2 text-[13px] leading-5 hover:underline"
                    >
                      {fact.statement}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Test cases</h2>
              <Button
                size="sm"
                variant="secondary"
                disabled={!canEdit || !cases || cases.length === 0 || running}
                onClick={async () => {
                  setRunning(true);
                  try {
                    await runCases({ botId: botId as never });
                  } finally {
                    setRunning(false);
                  }
                }}
              >
                {running ? "Running…" : "Run all"}
              </Button>
            </div>
            {!cases || cases.length === 0 ? (
              <p className="mt-2 text-[13px] text-[var(--text-3)]">Save a question after a chat to keep it as a regression check.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {cases.map((item) => (
                  <li key={item._id} className="rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] p-2.5 text-[13px]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{item.question}</span>
                      {item.lastResult ? (
                        <Chip tone={item.lastResult.passed ? "accent" : "danger"}>
                          {item.lastResult.passed ? "Pass" : "Fail"}
                        </Chip>
                      ) : null}
                    </div>
                    {item.lastResult && !item.lastResult.passed && (
                      <p className="mt-1 text-[12px] text-[var(--text-2)]">{item.lastResult.answer}</p>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void deleteCase({ caseId: item._id })}
                        className="mt-1 cursor-pointer border-0 bg-transparent p-0 text-[12px] text-[var(--text-3)] underline"
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </BlurFade>
  );
}
