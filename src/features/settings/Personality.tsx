import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Check } from "@/components/icons";
import { cn } from "@/lib/cn";
import {
  chipBase,
  chipOff,
  chipOn,
  lineField,
} from "@/features/builder/controls";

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
  const replyText = [toneLine[tone], proactivityLine[proactivity], signoff.trim()]
    .filter(Boolean)
    .join(" ");
  const toneLabel = TONES.find((item) => item.value === tone)?.label ?? tone;
  const accent = /^#[0-9a-fA-F]{6}$/.test(data.bot.widget.accent) ? data.bot.widget.accent : "#0E8F63";
  const initial = data.bot.name.slice(0, 1).toUpperCase() || "B";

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
    <div className="flex flex-col gap-8">
      <BotPageHeader botId={botId} botName={data.bot.name} title="Personality" />

      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
        <div className="flex min-w-0 flex-col gap-9">
          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]" id="personality-tone-label">
              Tone
            </p>
            <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
              How replies sound to customers.
            </p>
            <div
              role="radiogroup"
              aria-label="Tone"
              aria-labelledby="personality-tone-label"
              className="-mx-4 mt-2 flex flex-wrap gap-1"
            >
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
                    chipBase,
                    tone === item.value ? chipOn : chipOff,
                    "disabled:cursor-not-allowed disabled:opacity-40",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]">Languages</p>
            <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
              Replies use the language the customer writes in. Keep at least one.
            </p>
            <div className="-mx-4 mt-2 flex flex-wrap gap-1">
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
                      chipBase,
                      on ? chipOn : chipOff,
                      "disabled:cursor-not-allowed disabled:opacity-40",
                    )}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
            <label className="block">
              <span className="block text-[12px] font-medium text-[var(--text-2)]">Greeting</span>
              <input
                value={greeting}
                disabled={!canEdit}
                onChange={(e) => {
                  setGreeting(e.target.value);
                  setSaved(false);
                }}
                placeholder="Hello! How can I help?"
                className={cn(lineField, "mt-2 h-10 text-[15px] disabled:cursor-not-allowed disabled:opacity-50")}
              />
              <span className="mt-2 block text-[12px] text-[var(--text-3)]">
                The first message a customer sees.
              </span>
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium text-[var(--text-2)]">Sign-off</span>
              <input
                value={signoff}
                disabled={!canEdit}
                onChange={(e) => {
                  setSignoff(e.target.value);
                  setSaved(false);
                }}
                placeholder="Thanks for asking!"
                className={cn(lineField, "mt-2 h-10 text-[15px] disabled:cursor-not-allowed disabled:opacity-50")}
              />
              <span className="mt-2 block text-[12px] text-[var(--text-3)]">
                Optional closing line on replies.
              </span>
            </label>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]" id="personality-proactivity-label">
              Proactivity
            </p>
            <div
              role="radiogroup"
              aria-label="Proactivity"
              aria-labelledby="personality-proactivity-label"
              className="mt-2 flex flex-col divide-y divide-[var(--line)]"
            >
              {PROACTIVITY.map((item) => {
                const on = proactivity === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!canEdit}
                    onClick={() => {
                      setProactivity(item.value);
                      setSaved(false);
                    }}
                    className="flex min-h-[44px] w-full cursor-pointer items-start gap-3 border-0 bg-transparent py-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors",
                        on ? "bg-[var(--ink)] text-[var(--ink-text)]" : "bg-[var(--bg-surface-2)] text-transparent",
                      )}
                    >
                      <Check size={11} strokeWidth={2.5} />
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block text-[14px] leading-5 text-[var(--text-1)]",
                          on && "font-medium",
                        )}
                      >
                        {item.label}
                      </span>
                      <span className="block text-[12px] leading-5 text-[var(--text-2)]">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!canEdit || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            {saved && <span className="text-[13px] text-[var(--ok)]">Saved</span>}
            {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
            {error && (
              <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                {error}
              </span>
            )}
          </div>
        </div>

        <aside className="relative lg:sticky lg:top-24">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-4 top-2 rounded-full blur-3xl"
            style={{
              background: `radial-gradient(58% 52% at 62% 36%, color-mix(in srgb, ${accent} 45%, transparent), transparent 72%)`,
            }}
          />
          <div className="relative">
            <div className="mb-3 flex items-center gap-2 px-1">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
              <h2 className="text-[12px] font-medium text-[var(--text-2)]">Sample reply</h2>
            </div>
            <div className="overflow-hidden rounded-[26px] bg-[var(--bg-surface)] shadow-[var(--sh-stage)] ring-1 ring-[var(--line)]">
              <div className="flex items-center gap-3 px-4 py-3.5 text-white" style={{ background: accent }}>
                {data.logoUrl ? (
                  <img src={data.logoUrl} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-white/30" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-[14px] font-medium"
                  >
                    {initial}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium leading-5">{data.bot.name}</span>
                  <span className="block truncate text-[11px] leading-4 text-white/75">
                    Static sample, not a model answer
                  </span>
                </span>
              </div>
              <div className="flex flex-col gap-2.5 px-4 py-4">
                {greeting.trim() && (
                  <p className="max-w-[86%] self-start rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--text-1)]">
                    {greeting}
                  </p>
                )}
                <div className="mt-1 flex flex-col items-end gap-1">
                  <span className="pr-1 text-[10px] text-[var(--text-3)]">Sample question</span>
                  <p className="max-w-[86%] rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--ink-text)]">
                    Do you deliver to Ikeja?
                  </p>
                </div>
                <div className="flex flex-col items-start gap-1">
                  <span className="pl-1 text-[10px] text-[var(--text-3)]">
                    Sample reply · {toneLabel}
                  </span>
                  <p className="max-w-[92%] rounded-[18px] rounded-bl-[6px] bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--text-1)]">
                    {replyText}
                  </p>
                </div>
              </div>
            </div>
            <p className="mt-3 px-1 text-[11px] leading-4 text-[var(--text-3)]">
              A static example of your tone, greeting, sign-off and proactivity. It is not a model
              answer.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
