import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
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
  createdAt: number;
  syncedToSheetAt?: number;
};

function statusChip(status: string) {
  if (status === "handoff") return <Chip tone="warn">Needs you</Chip>;
  if (status === "owner") return <Chip tone="accent">You</Chip>;
  if (status === "resolved") return <Chip>Resolved</Chip>;
  return <Chip tone="accent">Open</Chip>;
}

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
          className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]"
          onSubmit={(e) => {
            e.preventDefault();
            void connectAndSync();
          }}
        >
          <h2 className="text-[16px] font-semibold">Connect Google Sheets</h2>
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
          className="h-9 max-w-xs text-[13px]"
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
      </div>

      <section className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">
        {rows.length === 0 ? (
          <div className="p-6">
            <p className="text-[14px] leading-6 text-[var(--text-3)]">
              {search.trim() || botFilter
                ? "No leads match these filters."
                : "Leads appear when a customer shares their contact."}
            </p>
          </div>
        ) : (
          <>
            <ul className="flex flex-col sm:hidden">
              {rows.map((row) => (
                <li key={row._id} className="flex flex-col gap-2 p-4">
                  <button
                    type="button"
                    onClick={() => navigate(`/app/inbox/${row.conversationId}`)}
                    className="w-full cursor-pointer border-0 bg-transparent p-0 text-left"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{row.name ?? "Customer"}</span>
                      {statusChip(row.conversationStatus)}
                    </span>
                    <span className="mt-1 block truncate text-[13px] text-[var(--text-2)]">
                      {row.phone ?? row.email ?? "No contact"}
                    </span>
                    <span className="mt-1 block truncate text-[13px] text-[var(--text-3)]">
                      {row.firstMessage || "No message yet."}
                    </span>
                    <span className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--text-3)]">
                      <span>{row.botName}</span>
                      <span>·</span>
                      <span>{formatRelative(row.createdAt)}</span>
                      {row.syncedToSheetAt && (
                        <>
                          <span>·</span>
                          <span>Synced</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="text-[12px] text-[var(--text-3)]">
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Contact</th>
                    <th className="px-4 py-3 font-medium">Bot</th>
                    <th className="px-4 py-3 font-medium">First message</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row._id}
                      onClick={() => navigate(`/app/inbox/${row.conversationId}`)}
                      className="cursor-pointer align-top"
                    >
                      <td className="px-4 py-3 font-medium">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/app/inbox/${row.conversationId}`);
                          }}
                          className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium hover:underline"
                        >
                          {row.name ?? "Customer"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-[var(--text-2)]">
                        {row.phone ?? row.email ?? "No contact"}
                        {row.phone && row.email && (
                          <span className="block text-[12px] text-[var(--text-3)]">{row.email}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[13px] text-[var(--text-2)]">{row.botName}</td>
                      <td className="max-w-[260px] px-4 py-3 text-[13px] text-[var(--text-2)]">
                        <span className="line-clamp-2">{row.firstMessage || "No message yet."}</span>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-[var(--text-3)]">
                        {formatRelative(row.createdAt)}
                        {row.syncedToSheetAt && <span className="block text-[11px]">Synced</span>}
                      </td>
                      <td className="px-4 py-3">{statusChip(row.conversationStatus)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
