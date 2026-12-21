import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft } from "@/components/icons";

const TONES = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "playful", label: "Playful" },
  { value: "concise", label: "Concise" },
] as const;

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "pcm", label: "Pidgin" },
  { code: "yo", label: "Yoruba" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
];

const PROACTIVITY = [
  { value: "answer", label: "Answer only", hint: "Reply to what the customer asked, nothing more." },
  { value: "suggest", label: "Answer and suggest", hint: "Add a short helpful next step when it is in your facts." },
  { value: "sell", label: "Answer and sell", hint: "Offer the next step from your facts when a customer is ready to buy." },
] as const;

type Tone = (typeof TONES)[number]["value"];
type Proactivity = (typeof PROACTIVITY)[number]["value"];

export function Personality() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  const updatePersonality = useMutation(api.bots.updatePersonality);
  const updateProactivity = useMutation(api.bots.updateProactivity);

  const [tone, setTone] = useState<Tone>("friendly");
  const [languages, setLanguages] = useState<string[]>(["en"]);
  const [greeting, setGreeting] = useState("");
  const [signoff, setSignoff] = useState("");
  const [proactivity, setProactivity] = useState<Proactivity>("answer");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data && !loaded) {
      setTone(data.bot.personality.tone);
      setLanguages(data.bot.personality.languages.length > 0 ? data.bot.personality.languages : ["en"]);
      setGreeting(data.bot.personality.greeting ?? "");
      setSignoff(data.bot.personality.signoff ?? "");
      setProactivity(data.bot.proactivity);
      setLoaded(true);
    }
  }, [data, loaded]);

  if (data === undefined) return <Skeleton className="h-96 w-full" />;
  const canEdit = data.role !== "viewer";

  const toneLine: Record<Tone, string> = {
    friendly: "Yes, we deliver to Ikeja in 1–2 days!",
    professional: "Yes, delivery to Ikeja takes 1–2 business days.",
    playful: "Ikeja? Yes! 1–2 days and it's on your doorstep.",
    concise: "Yes. Ikeja: 1–2 days.",
  };
  const proactivityLine: Record<Proactivity, string> = {
    answer: "",
    suggest: "You can also track it from the widget.",
    sell: "Want me to reserve one for you?",
  };
  const previewReply = [greeting.trim(), toneLine[tone], proactivityLine[proactivity], signoff.trim()]
    .filter(Boolean)
    .join(" ");

  const toggleLanguage = (code: string) => {
    setSaved(false);
    setLanguages((current) => {
      if (current.includes(code)) {
        return current.length === 1 ? current : current.filter((c) => c !== code);
      }
      return [...current, code];
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updatePersonality({
        botId: botId as never,
        tone,
        languages,
        greeting,
        signoff,
      });
      await updateProactivity({ botId: botId as never, proactivity });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/app/bots/${botId}/knowledge`}
          aria-label="Back to knowledge"
          className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div>
          <p className="text-[13px] text-[var(--text-3)]">{data.bot.name}</p>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Personality</h1>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="flex flex-col gap-5 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
        <div>
          <p className="text-[14px] font-medium">Tone</p>
          <p className="text-[13px] text-[var(--text-3)]">How replies sound to customers.</p>
          <div className="mt-2.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Tone">
            {TONES.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={tone === item.value}
                disabled={!canEdit}
                onClick={() => {
                  setTone(item.value);
                  setSaved(false);
                }}
                className={cn(
                  "min-h-[36px] cursor-pointer rounded-full border-0 px-3 text-[13px] disabled:cursor-not-allowed",
                  tone === item.value
                    ? "bg-[var(--ink)] font-medium text-[var(--ink-text)]"
                    : "bg-[var(--bg-surface-2)] text-[var(--text-2)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[14px] font-medium">Languages</p>
          <p className="text-[13px] text-[var(--text-3)]">Replies use the language the customer writes in.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {LANGUAGES.map((lang) => {
              const on = languages.includes(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={on}
                  disabled={!canEdit}
                  onClick={() => toggleLanguage(lang.code)}
                  className={cn(
                    "min-h-[36px] cursor-pointer rounded-full border-0 px-3 text-[13px] disabled:cursor-not-allowed",
                    on ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]" : "bg-[var(--bg-surface-2)] text-[var(--text-2)]",
                  )}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Greeting
            <input
              value={greeting}
              disabled={!canEdit}
              onChange={(e) => {
                setGreeting(e.target.value);
                setSaved(false);
              }}
              placeholder="Hello! How can I help?"
              className="h-11 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px] font-normal focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Sign-off
            <input
              value={signoff}
              disabled={!canEdit}
              onChange={(e) => {
                setSignoff(e.target.value);
                setSaved(false);
              }}
              placeholder="Thanks for asking!"
              className="h-11 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px] font-normal focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
            />
          </label>
        </div>

        <div>
          <p className="text-[14px] font-medium">Proactivity</p>
          <div className="mt-2.5" role="radiogroup" aria-label="Proactivity">
            <div className="flex rounded-full bg-[var(--bg-surface-2)] p-0.5">
              {PROACTIVITY.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={proactivity === item.value}
                  disabled={!canEdit}
                  onClick={() => {
                    setProactivity(item.value);
                    setSaved(false);
                  }}
                  className={cn(
                    "min-h-[32px] flex-1 cursor-pointer rounded-full border-0 px-2 text-[12px] font-medium disabled:cursor-not-allowed",
                    proactivity === item.value
                      ? "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-tab)]"
                      : "bg-transparent text-[var(--text-2)]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] leading-4 text-[var(--text-3)]">
              {PROACTIVITY.find((item) => item.value === proactivity)?.hint}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!canEdit || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
          {saved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
          {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
          {error && (
            <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
              {error}
            </span>
          )}
        </div>
      </section>

        <aside className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)] lg:sticky lg:top-24">
          <p className="text-[12px] tracking-[0.08em] text-[var(--text-3)] uppercase">Sample reply</p>
          <div className="rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3 text-[13px] leading-5">
            <p className="text-[11px] text-[var(--text-3)]">Customer</p>
            <p className="text-[var(--text-2)]">Do you deliver to Ikeja?</p>
            <p className="mt-3 text-[11px] text-[var(--text-3)]">{data.bot.name}</p>
            <p className="text-[var(--text-1)]">{previewReply}</p>
          </div>
          <p className="text-[12px] leading-4 text-[var(--text-3)]">
            A static example of your tone, greeting, sign-off and proactivity, not a model answer.
          </p>
        </aside>
      </div>
    </div>
  );
}
