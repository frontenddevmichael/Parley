import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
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
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canEdit = current?.role !== "viewer";

  const apply = async (templateKey: string) => {
    if (!workspaceId || !canEdit || busyKey) return;
    setError(null);
    setBusyKey(templateKey);
    try {
      const result = await applyTemplate({
        workspaceId,
        templateKey,
        ...(botName.trim() ? { name: botName.trim() } : {}),
      });
      navigate(`/app/bots/${result.botId}/interview`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a bot from this template.");
    } finally {
      setBusyKey(null);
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.02em]">Templates</h1>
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

      <div className="max-w-md">
        <label htmlFor="template-bot-name" className="block text-[13px] font-medium text-[var(--text-2)]">
          Bot name (optional)
        </label>
        <Input
          id="template-bot-name"
          className="mt-1.5"
          placeholder="Leave empty to use the template name"
          value={botName}
          onChange={(e) => setBotName(e.target.value)}
          disabled={!canEdit}
        />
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
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => (
            <Card key={template.key} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
                    <Bot size={18} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{template.name}</h2>
                </div>
                <Chip tone="neutral">{template.starterQuestions.length} questions</Chip>
              </div>
              <p className="text-[13px] leading-5 text-[var(--text-2)]">{template.description}</p>
              <ul className="flex flex-col gap-1.5">
                {template.starterQuestions.slice(0, 4).map((item, index) => (
                  <li key={`${item.category}-${index}`} className="flex items-start gap-2 text-[13px] leading-5 text-[var(--text-2)]">
                    <span className="mt-0.5 shrink-0 rounded-full bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-3)]">
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                    <span>{item.question}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-2">
                <Button
                  size="sm"
                  className="w-full"
                  disabled={!canEdit || busyKey !== null}
                  onClick={() => void apply(template.key)}
                >
                  {busyKey === template.key ? "Creating…" : "Use template"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
