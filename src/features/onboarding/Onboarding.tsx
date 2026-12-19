import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { ArrowLeft, Globe, FileUp, MessageCircleQuestion } from "@/components/icons";

const BUSINESS_TYPES = [
  { key: "fashion", label: "Fashion" },
  { key: "food", label: "Food" },
  { key: "beauty", label: "Beauty" },
  { key: "services", label: "Services" },
  { key: "retail", label: "Retail" },
  { key: "other", label: "Other" },
];

type LearnPath = "website" | "files" | "interview";

export function Onboarding() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const createWorkspace = useMutation(api.workspaces.create);
  const updateWorkspace = useMutation(api.workspaces.update);
  const createBot = useMutation(api.bots.create);
  const applyTemplate = useMutation(api.bots.applyTemplate);

  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [templateKey, setTemplateKey] = useState("other");
  const [paths, setPaths] = useState<LearnPath[]>(["website"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5">
        <div className="w-full max-w-lg">
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const togglePath = (path: LearnPath) => {
    setPaths((list) => (list.includes(path) ? list.filter((p) => p !== path) : [...list, path]));
  };

  const finish = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!name.trim()) throw new Error("Enter your business name.");
      let workspaceId = current?.workspace._id;
      if (!workspaceId) {
        workspaceId = await createWorkspace({ name: name.trim(), kind: "business" });
      } else {
        await updateWorkspace({ workspaceId, name: name.trim() });
      }
      const botId = await createBot({ workspaceId, name: name.trim(), templateKey });
      await applyTemplate({ botId, templateKey });
      if (paths.includes("interview") && !paths.includes("website") && !paths.includes("files")) {
        navigate(`/app/bots/${botId}/knowledge`, { replace: true });
      } else {
        navigate(`/app/bots/${botId}/sources/new`, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your bot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
      <Card className="w-full max-w-lg">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-[var(--r-xs)] bg-[var(--ink)] text-[13px] font-semibold text-[var(--ink-text)]">
            P
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${(step / 3) * 100}%` }}
            />
          </div>
          <span className="text-[12px] text-[var(--text-3)]">Step {step} of 3</span>
        </div>

        {step === 1 && (
          <div className="mt-6">
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">
              What's your business called?
            </h1>
            <p className="mt-1.5 text-[15px] leading-6 text-[var(--text-2)]">
              This name appears on your bot and in messages.
            </p>
            <label htmlFor="business-name" className="mt-5 block text-[13px] font-medium text-[var(--text-2)]">
              Business name
            </label>
            <Input
              id="business-name"
              className="mt-1.5"
              placeholder="Maison Ola"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
            <p className="mt-5 text-[13px] font-medium text-[var(--text-2)]">Business type</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {BUSINESS_TYPES.map((type) => (
                <button
                  key={type.key}
                  type="button"
                  onClick={() => setTemplateKey(type.key)}
                  aria-pressed={templateKey === type.key}
                  className={cn(
                    "min-h-[44px] cursor-pointer rounded-full border-0 px-4 text-[14px] font-medium",
                    templateKey === type.key
                      ? "bg-[var(--ink)] text-[var(--ink-text)]"
                      : "bg-[var(--bg-surface-2)] text-[var(--text-2)] hover:text-[var(--text-1)]",
                  )}
                >
                  {type.label}
                </button>
              ))}
            </div>
            <div className="mt-7 flex justify-end">
              <Button onClick={() => setStep(2)} disabled={!name.trim()}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-6">
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">
              How should Parley learn about it?
            </h1>
            <p className="mt-1.5 text-[15px] leading-6 text-[var(--text-2)]">
              Pick one or more. You can add more later.
            </p>
            <div className="mt-5 flex flex-col gap-3">
              {[
                { key: "website" as const, icon: Globe, title: "Add my website", body: "Parley reads your public pages." },
                { key: "files" as const, icon: FileUp, title: "Upload files", body: "PDF, DOCX, or photos of price lists." },
                {
                  key: "interview" as const,
                  icon: MessageCircleQuestion,
                  title: "Just ask me questions",
                  body: "Parley interviews you, one question at a time.",
                },
              ].map((option) => {
                const Icon = option.icon;
                const selected = paths.includes(option.key);
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => togglePath(option.key)}
                    aria-pressed={selected}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-3 rounded-[var(--r-md)] border-0 p-4 text-left",
                      selected
                        ? "bg-[var(--accent-soft)] shadow-[0_0_0_1.5px_var(--accent)]"
                        : "bg-[var(--bg-surface-2)] hover:bg-[var(--bg-sunken)]",
                    )}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface)] text-[var(--text-1)]">
                      <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-[15px] font-medium">{option.title}</span>
                      <span className="block text-[13px] text-[var(--text-2)]">{option.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-7 flex items-center justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>
                <ArrowLeft size={16} aria-hidden="true" /> Back
              </Button>
              <Button onClick={() => setStep(3)} disabled={paths.length === 0}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-6">
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Ready to set up</h1>
            <div className="mt-4 flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-4 text-[14px]">
              <p>
                <span className="text-[var(--text-3)]">Business:</span> {name || "—"}
              </p>
              <p>
                <span className="text-[var(--text-3)]">Type:</span>{" "}
                {BUSINESS_TYPES.find((t) => t.key === templateKey)?.label}
              </p>
              <p>
                <span className="text-[var(--text-3)]">Start with:</span>{" "}
                {paths.map((p) => (p === "website" ? "Website" : p === "files" ? "Files" : "Interview")).join(", ")}
              </p>
            </div>
            {error && (
              <p role="alert" className="mt-3 text-[13px] font-medium text-[var(--danger)]">
                {error}
              </p>
            )}
            <div className="mt-7 flex items-center justify-between">
              <Button variant="ghost" onClick={() => setStep(2)} disabled={busy}>
                <ArrowLeft size={16} aria-hidden="true" /> Back
              </Button>
              <Button onClick={() => void finish()} disabled={busy || !name.trim()}>
                {busy ? "Creating…" : "Create bot"}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
