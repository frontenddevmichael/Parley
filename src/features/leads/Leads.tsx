import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Check, ChevronRight, Mail, Phone, Users, X } from "@/components/icons";
import { formatRelative } from "@/lib/format";

type LeadRow = {
  _id: string;
  conversationId: string;
  botId: string;
  botName: string;
  name?: string;
  phone?: string;
  email?: string;
  note?: string;
  firstMessage: string;
  conversationStatus: string;
  channel?: string;
  createdAt: number;
  syncedToSheetAt?: number;
};

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  handoff: "Needs you",
  owner: "With you",
  resolved: "Resolved",
};

const CHANNEL_LABEL: Record<string, string> = {
  widget: "Website widget",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  sandbox: "Sandbox",
};

function formatDateTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Dot() {
  return <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />;
}

function statusChip(status: string) {
  if (status === "handoff")
    return (
      <Chip tone="warn">
        <Dot />
        Needs you
      </Chip>
    );
  if (status === "owner")
    return (
      <Chip tone="accent">
        <Dot />
        With you
      </Chip>
    );
  if (status === "resolved")
    return (
      <Chip>
        <Dot />
        Resolved
      </Chip>
    );
  return (
    <Chip tone="success">
      <Dot />
      Open
    </Chip>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2.5">
      <p className="text-[11px] leading-4 text-[var(--text-3)]">{label}</p>
      <div className="mt-0.5 truncate text-[13px] font-medium leading-5 text-[var(--text-1)]">{value}</div>
    </div>
  );
}

const ICON_BUTTON =
  "flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]";

export function Leads() {
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const settings = useQuery(api.leads.settings, workspaceId ? { workspaceId } : "skip");
  const exportCsv = useAction(api.leads.exportCsv);
  const saveSheetWebhook = useAction(api.leads.saveSheetWebhook);
  const syncToSheet = useAction(api.leads.syncToSheet);
  const [search, setSearch] = useState("");
  const [botFilter, setBotFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const leads = useQuery(
    api.leads.list,
    workspaceId
      ? {
          workspaceId,
          ...(botFilter ? { botId: botFilter as never } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        }
      : "skip",
  );
  const [busy, setBusy] = useState(false);
  const [showSheetForm, setShowSheetForm] = useState(false);
  const [sheetUrl, setSheetUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (current === undefined || leads === undefined || settings === undefined) {
    return <Skeleton className="h-[420px] w-full" />;
  }

  const canEdit = settings.role !== "viewer";
  const rows = leads.items as LeadRow[];
  const filtered = statusFilter
    ? rows.filter((row) => row.conversationStatus === statusFilter)
    : rows;
  const selected = selectedId ? rows.find((row) => row._id === selectedId) ?? null : null;
  const hasFilters = Boolean(search.trim() || botFilter || statusFilter);

  const clearFilters = () => {
    setSearch("");
    setBotFilter("");
    setStatusFilter("");
  };

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("Could not copy. Select the text and copy it manually.");
    }
  };

  const downloadCsv = async () => {
    if (!workspaceId || busy) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await exportCsv({
        workspaceId,
        ...(botFilter ? { botId: botFilter as never } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${result.rowCount} ${result.rowCount === 1 ? "lead" : "leads"} to CSV.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export leads.");
    } finally {
      setBusy(false);
    }
  };

  const runSync = async () => {
    if (!workspaceId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await syncToSheet({
        workspaceId,
        ...(botFilter ? { botId: botFilter as never } : {}),
      });
      setNotice(
        result.synced === 0
          ? "No leads to sync yet."
          : `Synced ${result.synced} ${result.synced === 1 ? "lead" : "leads"} to Google Sheets.`,
      );
      setShowSheetForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync to Google Sheets.");
    } finally {
      setBusy(false);
    }
  };

  const startSync = () => {
    setError(null);
    setNotice(null);
    if (settings.configured) {
      void runSync();
    } else {
      setShowSheetForm(true);
    }
  };

  const connectAndSync = async () => {
    if (!workspaceId || busy) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await saveSheetWebhook({ workspaceId, url: sheetUrl.trim() });
      setSheetUrl("");
      await runSync();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect Google Sheets.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Leads</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Customers who shared their contact details in a conversation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void downloadCsv()}>
            Export CSV
          </Button>
          {canEdit && (
            <Button size="sm" disabled={busy} onClick={startSync}>
              {busy ? "Working…" : "Sync to Google Sheets"}
            </Button>
          )}
        </div>
      </div>

      {showSheetForm && canEdit && (
        <form
          className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void connectAndSync();
          }}
        >
          <h2 className="text-[15px] font-semibold">Connect Google Sheets</h2>
          <p className="text-[13px] leading-5 text-[var(--text-2)]">
            Open your Google Sheet, choose Extensions, then Apps Script. Deploy a web app that accepts POST requests,
            then paste its web app URL here. Parley sends each lead row to that URL.
          </p>
          <label htmlFor="sheets-url" className="text-[12px] text-[var(--text-2)]">
            Google Apps Script web app URL
          </label>
          <Input
            id="sheets-url"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/…/exec"
            className="h-10 text-[13px]"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || !sheetUrl.trim()}>
              {busy ? "Connecting…" : "Connect and sync"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowSheetForm(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-[13px] font-medium text-[var(--ok)]">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search leads"
          placeholder="Search name, phone, email, or message"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 w-full max-w-xs text-[13px]"
        />
        <select
          aria-label="Filter leads by bot"
          value={botFilter}
          onChange={(e) => setBotFilter(e.target.value)}
          className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2 text-[13px]"
        >
          <option value="">All bots</option>
          {(bots ?? []).map((bot) => (
            <option key={bot._id} value={bot._id}>
              {bot.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter leads by conversation status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2 text-[13px]"
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {hasFilters && (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">All leads</h2>
          <span className="tabular text-[12px] text-[var(--text-3)]">{filtered.length}</span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? "No leads match these filters" : "No leads yet"}
            help={
              hasFilters
                ? "Clear the search or filters to see everyone again."
                : "Leads appear here when a customer shares their contact details in a conversation."
            }
            action={
              hasFilters ? (
                <Button size="sm" variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((row) => (
              <button
                key={row._id}
                type="button"
                onClick={() => setSelectedId(row._id)}
                className="group flex cursor-pointer flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 text-left transition-colors hover:bg-[var(--bg-surface-2)]/50"
              >
                <div className="flex items-start gap-3">
                  <Avatar name={row.name ?? row.email ?? row.phone ?? "Lead"} size={36} variant="beam" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium leading-5">{row.name ?? "Customer"}</p>
                    <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">
                      {row.botName} · {formatRelative(row.createdAt)}
                    </p>
                  </div>
                  {statusChip(row.conversationStatus)}
                </div>

                <div className="flex flex-col gap-1 text-[13px] text-[var(--text-2)]">
                  {row.email && (
                    <span className="flex min-w-0 items-center gap-2">
                      <Mail size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                      <span className="truncate">{row.email}</span>
                    </span>
                  )}
                  {row.phone && (
                    <span className="flex min-w-0 items-center gap-2">
                      <Phone size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                      <span className="truncate">{row.phone}</span>
                    </span>
                  )}
                  {!row.email && !row.phone && (
                    <span className="text-[var(--text-3)]">No contact details</span>
                  )}
                </div>

                <p className="line-clamp-2 min-h-[40px] text-[13px] leading-5 text-[var(--text-2)]">
                  {row.firstMessage || "No message yet."}
                </p>

                <div className="mt-auto flex items-center justify-between gap-2 text-[11px] text-[var(--text-3)]">
                  <span className="inline-flex items-center gap-1.5">
                    {row.syncedToSheetAt ? (
                      <>
                        <Check size={12} aria-hidden="true" />
                        Synced to Sheets
                      </>
                    ) : (
                      "Not synced"
                    )}
                  </span>
                  <ChevronRight
                    size={14}
                    className="transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <Dialog.Root
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
          {selected && (
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-[480px] flex-col overflow-y-auto bg-[var(--bg-surface)] p-5 shadow-[var(--sh-dock)] focus:outline-none"
            >
              <div className="flex items-center justify-between gap-3">
                <Dialog.Title className="text-[17px] font-semibold">Lead preview</Dialog.Title>
                <div className="flex items-center gap-1">
                  {selected.email && (
                    <button
                      type="button"
                      onClick={() => void copy(selected.email ?? "", "email")}
                      aria-label="Copy email"
                      title="Copy email"
                      className={ICON_BUTTON}
                    >
                      {copied === "email" ? <Check size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
                    </button>
                  )}
                  {selected.phone && (
                    <button
                      type="button"
                      onClick={() => void copy(selected.phone ?? "", "phone")}
                      aria-label="Copy phone"
                      title="Copy phone"
                      className={ICON_BUTTON}
                    >
                      {copied === "phone" ? <Check size={16} aria-hidden="true" /> : <Phone size={16} aria-hidden="true" />}
                    </button>
                  )}
                  <Dialog.Close asChild>
                    <button type="button" aria-label="Close lead preview" className={ICON_BUTTON}>
                      <X size={16} aria-hidden="true" />
                    </button>
                  </Dialog.Close>
                </div>
              </div>

              <div className="mt-6 flex items-center gap-3">
                <Avatar
                  name={selected.name ?? selected.email ?? selected.phone ?? "Lead"}
                  size={52}
                  variant="beam"
                />
                <div className="min-w-0">
                  <p className="truncate text-[20px] font-semibold leading-7 tracking-[-0.01em]">
                    {selected.name ?? "Customer"}
                  </p>
                  <div className="mt-1 flex flex-col gap-0.5 text-[12px] leading-4 text-[var(--text-2)]">
                    {selected.email && (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Mail size={12} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                        <span className="truncate">{selected.email}</span>
                      </span>
                    )}
                    {selected.phone && (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Phone size={12} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                        <span className="truncate">{selected.phone}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <Field label="Bot" value={selected.botName} />
                <Field
                  label="Channel"
                  value={selected.channel ? CHANNEL_LABEL[selected.channel] ?? selected.channel : "Unknown"}
                />
                <Field label="Captured" value={formatDateTime(selected.createdAt)} />
                <Field label="Conversation" value={statusChip(selected.conversationStatus)} />
                <div className="col-span-2">
                  <Field
                    label="Google Sheets"
                    value={
                      selected.syncedToSheetAt
                        ? `Synced ${formatRelative(selected.syncedToSheetAt)}`
                        : "Not synced"
                    }
                  />
                </div>
              </div>

              <div className="mt-6">
                <h3 className="text-[13px] font-semibold">First message</h3>
                <p className="mt-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3.5 py-3 text-[13px] leading-5 text-[var(--text-2)]">
                  {selected.firstMessage || "No message yet."}
                </p>
              </div>

              {selected.note && (
                <div className="mt-6">
                  <h3 className="text-[13px] font-semibold">Note</h3>
                  <div className="mt-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3.5 py-3">
                    <p className="text-[11px] leading-4 text-[var(--text-3)]">Captured by {selected.botName}</p>
                    <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">{selected.note}</p>
                  </div>
                </div>
              )}

              <div className="mt-auto pt-6">
                <Button className="w-full" onClick={() => navigate(`/app/inbox/${selected.conversationId}`)}>
                  Open conversation
                </Button>
              </div>
            </Dialog.Content>
          )}
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
