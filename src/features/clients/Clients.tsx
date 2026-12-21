import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Folder, Plus } from "@/components/icons";

function healthChip(health: { key: string; label: string }) {
  if (health.key === "healthy") return <Chip tone="success">{health.label}</Chip>;
  if (health.key === "attention") return <Chip tone="warn">{health.label}</Chip>;
  return <Chip>{health.label}</Chip>;
}

export function Clients() {
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const data = useQuery(api.agency.clients, workspaceId ? { workspaceId } : "skip");
  const createWorkspace = useMutation(api.workspaces.create);
  const createClient = useMutation(api.agency.createClient);
  const setDefault = useMutation(api.workspaces.setDefault);
  const createShareLink = useMutation(api.agency.createShareLink);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [botName, setBotName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [shareFor, setShareFor] = useState<string | null>(null);
  const [shareDays, setShareDays] = useState("30");
  const [shareBusy, setShareBusy] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<
    Record<string, { url: string; expiresAt: number | null }>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (current === undefined || data === undefined) {
    return <Skeleton className="h-[420px] w-full" />;
  }
  if (!workspaceId) {
    return (
      <p className="text-[14px] text-[var(--text-3)]">
        Sign out and sign in again to create your workspace.
      </p>
    );
  }

  const createAgencyWorkspace = async () => {
    if (busy) return;
    setError(null);
    setBusy("agency");
    try {
      const id = await createWorkspace({
        name: `${current.workspace.name} Agency`,
        kind: "agency",
      });
      await setDefault({ workspaceId: id });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the agency workspace.");
      setBusy(null);
    }
  };

  const submitClient = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setCreated(null);
    setBusy("client");
    try {
      const result = await createClient({
        agencyWorkspaceId: workspaceId,
        name,
        botName: botName.trim() || undefined,
      });
      setCreated(`Created ${name.trim()}.`);
      setName("");
      setBotName("");
      setShowForm(false);
      void result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the client workspace.");
    } finally {
      setBusy(null);
    }
  };

  const shareReport = async (clientId: string) => {
    if (shareBusy) return;
    setError(null);
    setShareBusy(clientId);
    try {
      const expiresInDays = shareDays === "" ? undefined : Number(shareDays);
      const result = await createShareLink({
        workspaceId: clientId as never,
        expiresInDays,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setShareLinks((prev) => ({
        ...prev,
        [clientId]: { url: `${origin}/r/${result.token}`, expiresAt: result.expiresAt },
      }));
      setShareFor(clientId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the report link.");
    } finally {
      setShareBusy(null);
    }
  };

  const copyShareLink = async (clientId: string) => {
    const link = shareLinks[clientId];
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(clientId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError("Could not copy the link. Select and copy it manually.");
    }
  };

  const openClient = async (clientId: string, clientName: string) => {
    if (busy) return;
    setError(null);
    setBusy(clientId);
    try {
      await setDefault({ workspaceId: clientId as never });
      navigate("/app");
      void clientName;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the client workspace.");
      setBusy(null);
    }
  };

  if (!data.isAgency) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Clients</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Manage several client businesses from one agency workspace.
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
          >
            {error}
          </p>
        )}
        <section className="flex flex-col items-center gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-5 py-12 text-center shadow-[var(--sh-1)]">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Folder size={20} aria-hidden="true" />
          </span>
          <p className="text-[15px] font-medium">This is a business workspace</p>
          <p className="max-w-[420px] text-[13px] leading-5 text-[var(--text-2)]">
            Client workspaces live in an agency workspace. Create one to add clients, switch into
            their workspaces and keep their bots separate. You can switch back at any time from the
            workspace menu.
          </p>
          {data.role === "owner" || data.role === "admin" ? (
            <Button
              disabled={busy === "agency"}
              onClick={() => void createAgencyWorkspace()}
              className="mt-1"
            >
              {busy === "agency" ? "Creating…" : "Create agency workspace"}
            </Button>
          ) : (
            <p className="text-[12px] text-[var(--text-3)]">
              Only owners and admins can create an agency workspace.
            </p>
          )}
        </section>
      </div>
    );
  }

  const canManage = data.role === "owner" || data.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Clients</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            {data.clients.length === 1
              ? "1 client workspace"
              : `${data.clients.length} client workspaces`}{" "}
            under {current.workspace.name}.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} aria-hidden="true" />
            {showForm ? "Close" : "Add client workspace"}
          </Button>
        )}
      </div>

      {!canManage && (
        <p className="text-[13px] text-[var(--text-3)]">
          Only owners and admins can add client workspaces.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
        >
          {error}
        </p>
      )}
      {created && (
        <p
          role="status"
          className="rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2 text-[13px] leading-5 text-[var(--text-2)]"
        >
          {created}
        </p>
      )}

      {showForm && canManage && (
        <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <div>
            <h2 className="text-[15px] font-semibold">Add client workspace</h2>
            <p className="mt-1 text-[13px] text-[var(--text-2)]">
              The client starts on the Free plan with a fresh, separate workspace.
            </p>
          </div>
          <form onSubmit={(e) => void submitClient(e)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-[13px] font-medium">
              Business name
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Beauty"
                aria-label="Client business name"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1.5 text-[13px] font-medium">
              First bot name <span className="font-normal text-[var(--text-3)]">(optional)</span>
              <Input
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder="Ada Assistant"
                aria-label="First bot name"
              />
            </label>
            <Button type="submit" disabled={busy === "client"}>
              {busy === "client" ? "Creating…" : "Create client"}
            </Button>
          </form>
        </section>
      )}

      {data.clients.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-5 py-12 text-center shadow-[var(--sh-1)]">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Folder size={20} aria-hidden="true" />
          </span>
          <p className="text-[15px] font-medium">No client workspaces yet</p>
          <p className="max-w-[380px] text-[13px] leading-5 text-[var(--text-2)]">
            Add a client workspace to set up a bot for a client business. Each client gets its own
            bots, knowledge and conversations.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.clients.map((client) => (
            <section
              key={client.workspaceId}
              className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-semibold">{client.name}</h2>
                  <p className="mt-0.5 text-[12px] capitalize text-[var(--text-3)]">
                    {client.plan} plan
                  </p>
                </div>
                {healthChip(client.health)}
              </div>
              <dl className="flex flex-col gap-1.5 text-[13px]">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[var(--text-2)]">Bots</dt>
                  <dd className="tabular font-medium">
                    {client.bots} {client.liveBots > 0 && (
                      <span className="font-normal text-[var(--text-3)]">
                        · {client.liveBots} live
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[var(--text-2)]">Conversations this month</dt>
                  <dd className="tabular font-medium">{client.conversationsThisMonth}</dd>
                </div>
                {client.openUnanswered > 0 && (
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-[var(--text-2)]">Open unanswered</dt>
                    <dd className="tabular font-medium text-[var(--warn)]">
                      {client.openUnanswered}
                    </dd>
                  </div>
                )}
              </dl>
              {canManage && (
                <div className="flex flex-col gap-2">
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => void shareReport(client.workspaceId)}
                    disabled={shareBusy === client.workspaceId}
                  >
                    {shareBusy === client.workspaceId ? "Creating link…" : "Share report"}
                  </Button>
                  {shareFor === client.workspaceId && shareLinks[client.workspaceId] && (
                    <div
                      role="status"
                      className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2.5 text-[13px] leading-5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-2)]">
                          Expires
                          <select
                            value={shareDays}
                            aria-label={`Expiry for ${client.name} report link`}
                            onChange={(e) => setShareDays(e.target.value)}
                            className="h-8 rounded-[var(--r-xs)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-1)] focus:outline-none"
                          >
                            <option value="">Never</option>
                            <option value="7">In 7 days</option>
                            <option value="30">In 30 days</option>
                            <option value="90">In 90 days</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          onClick={() => void shareReport(client.workspaceId)}
                          className="cursor-pointer border-0 bg-transparent text-[12px] text-[var(--accent)] underline underline-offset-2"
                        >
                          New link
                        </button>
                      </div>
                      <code className="min-w-0 truncate rounded-[var(--r-xs)] bg-[var(--bg-surface)] px-2 py-1 text-[12px] text-[var(--text-2)]">
                        {shareLinks[client.workspaceId].url}
                      </code>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12px] text-[var(--text-3)]">
                          {shareLinks[client.workspaceId].expiresAt
                            ? `Expires ${new Date(shareLinks[client.workspaceId].expiresAt as number).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}`
                            : "No expiry"}
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void copyShareLink(client.workspaceId)}
                        >
                          {copiedId === client.workspaceId ? "Copied" : "Copy link"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-auto pt-1">
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={busy === client.workspaceId}
                  onClick={() => void openClient(client.workspaceId, client.name)}
                >
                  {busy === client.workspaceId ? "Opening…" : "Open"}
                </Button>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
