import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft, Bot, LayoutGrid } from "@/components/icons";

const CATEGORY_LABELS: Record<string, string> = {
  pricing: "Pricing",
  products: "Products",
  delivery: "Delivery",
  payments: "Payments",
  returns: "Returns",
  hours: "Hours",
  location: "Location",
  contact: "Contact",
  policies: "Policies",
  other: "Other",
};

export function TemplateGallery() {
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const templates = useQuery(api.templates.list, workspaceId ? { workspaceId } : "skip");
  const applyTemplate = useMutation(api.templates.apply);
  const [botName, setBotName] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = current?.role !== "viewer";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !templates) return templates ?? [];
    return templates.filter((template) =>
      [template.name, template.description, ...template.starterQuestions.map((item) => item.question)]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [templates, query]);

  const selectedTemplate = templates?.find((template) => template.key === selected) ?? null;

  const create = async () => {
    if (!workspaceId || !canEdit || !selected || busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await applyTemplate({
        workspaceId,
        templateKey: selected,
        ...(botName.trim() ? { name: botName.trim() } : {}),
      });
      navigate(`/app/bots/${result.botId}/interview`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a bot from this template.");
    } finally {
      setBusy(false);
    }
  };

  if (current === undefined || templates === undefined) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-10 w-56" />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Templates</h1>
          <p className="mt-1 text-[14px] leading-5 text-[var(--text-2)]">
            Start a draft bot with starter interview questions for your kind of business.
          </p>
        </div>
        <Link to="/app/bots">
          <Button size="sm" variant="secondary">
            <ArrowLeft size={16} aria-hidden="true" /> Bots
          </Button>
        </Link>
      </div>

      {!canEdit && (
        <p className="text-[13px] text-[var(--text-3)]">Viewers can read only. Ask an editor to create a bot.</p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          aria-label="Search templates"
          placeholder="Search templates and questions"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="sm:max-w-xs"
        />
        <div className="sm:ml-auto sm:w-64">
          <label htmlFor="template-bot-name" className="sr-only">
            Bot name (optional)
          </label>
          <Input
            id="template-bot-name"
            placeholder="Bot name (optional)"
            value={botName}
            onChange={(event) => setBotName(event.target.value)}
            disabled={!canEdit}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      {templates.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-3)]">
            <LayoutGrid size={24} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2 className="text-[17px] font-semibold">No templates yet</h2>
          <p className="max-w-sm text-[14px] text-[var(--text-2)]">
            Templates are added from the business seed. Run the seed to add them.
          </p>
        </Card>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[var(--text-3)]">No templates match “{query.trim()}”.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((template) => {
              const isSelected = selected === template.key;
              const isExpanded = expanded === template.key;
              const questions = isExpanded ? template.starterQuestions : template.starterQuestions.slice(0, 2);
              return (
                <Card
                  key={template.key}
                  className={cn(
                    "relative flex flex-col gap-3 transition-colors",
                    isSelected && "outline outline-1 -outline-offset-1 outline-[var(--ink)]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelected(template.key)}
                    aria-pressed={isSelected}
                    aria-label={`Select ${template.name}`}
                    className="absolute inset-0 z-0 cursor-pointer rounded-[var(--r-lg)]"
                  />
                  <div className="pointer-events-none relative z-10 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
                          <Bot size={18} strokeWidth={1.5} aria-hidden="true" />
                        </span>
                        <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{template.name}</h2>
                      </div>
                      {isSelected && <span className="text-[11px] font-medium text-[var(--text-2)]">Selected</span>}
                    </div>
                    <p className="text-[13px] leading-5 text-[var(--text-2)]">{template.description}</p>
                    <ul className="flex flex-col gap-1.5">
                      {questions.map((item, index) => (
                        <li key={`${item.category}-${index}`} className="flex items-start gap-2 text-[13px] leading-5 text-[var(--text-2)]">
                          <span className="mt-0.5 shrink-0 rounded-full bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-3)]">
                            {CATEGORY_LABELS[item.category] ?? item.category}
                          </span>
                          <span>{item.question}</span>
                        </li>
                      ))}
                    </ul>
                    {template.starterQuestions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setExpanded(isExpanded ? null : template.key)}
                        className="pointer-events-auto w-fit cursor-pointer border-0 bg-transparent p-0 text-[12px] text-[var(--text-3)] underline underline-offset-2 hover:text-[var(--text-1)]"
                      >
                        {isExpanded ? "Show less" : `+${template.starterQuestions.length - 2} more`}
                      </button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {selectedTemplate && (
            <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-3 shadow-[var(--sh-dock)]">
              <span className="text-[13px] text-[var(--text-2)]">
                Selected: <span className="font-medium text-[var(--text-1)]">{selectedTemplate.name}</span>
              </span>
              <div className="ml-auto flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelected(null)} disabled={busy}>
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void create()} disabled={!canEdit || busy}>
                  {busy ? "Creating…" : "Create draft bot"}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
