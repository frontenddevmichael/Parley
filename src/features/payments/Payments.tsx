import { useState } from "react";
import { Link } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatNaira, formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ExternalLink } from "@/components/icons";

type Tab = "links" | "settings";

type LinkRow = {
  _id: string;
  conversationId: string;
  customer: string;
  productName: string | null;
  amountKobo: number;
  status: string;
  url: string;
  createdAt: number;
  paidAt: number | null;
};

function statusChip(status: string) {
  if (status === "paid") return <Chip tone="success">Paid</Chip>;
  if (status === "failed") return <Chip tone="danger">Failed</Chip>;
  if (status === "expired") return <Chip>Expired</Chip>;
  return <Chip tone="warn">Pending</Chip>;
}

export function Payments() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const links = useQuery(api.payments.list, workspaceId ? { workspaceId } : "skip");
  const settings = useQuery(api.payments.settings, workspaceId ? { workspaceId } : "skip");
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const saveKey = useAction(api.payments.saveKey);
  const [tab, setTab] = useState<Tab>("links");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const env = import.meta.env as unknown as Record<string, string | undefined>;
  const webhookUrl = `${env.VITE_CONVEX_SITE_URL ?? ""}/webhooks/paystack`;
  const firstBotId = bots?.[0]?._id;
  const catalogLink = firstBotId ? `/app/bots/${firstBotId}/catalog` : "/app/bots";

  if (current === undefined || links === undefined || settings === undefined) {
    return <Skeleton className="h-[420px] w-full" />;
  }

  const canEdit = settings.role !== "viewer";
  const rows = links.items as LinkRow[];

  const connect = async () => {
    if (!workspaceId || busy) return;
    setError(null);
    setNotice(null);
    if (!key.trim()) {
      setError("Paste your Paystack secret key first.");
      return;
    }
    setBusy(true);
    try {
      await saveKey({ workspaceId, key: key.trim() });
      setKey("");
      setNotice("Paystack connected. You can create payment links from the inbox.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the key.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Payments</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Payment links for customers. Paid links update here from Paystack.
          </p>
        </div>
        <div
          className="flex rounded-full bg-[var(--bg-surface-2)] p-0.5"
          role="tablist"
          aria-label="Payments sections"
        >
          {(
            [
              { value: "links", label: "Links" },
              { value: "settings", label: "Settings" },
            ] as Array<{ value: Tab; label: string }>
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              onClick={() => setTab(item.value)}
              className={cn(
                "min-h-[32px] cursor-pointer rounded-full border-0 bg-transparent px-3 text-[12px] font-medium",
                tab === item.value
                  ? "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-1)]"
                  : "text-[var(--text-2)]",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "links" ? (
        <section className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">
          {rows.length === 0 ? (
            <div className="flex flex-col items-start gap-2 p-6">
              <h2 className="text-[16px] font-semibold">No payment links yet</h2>
              <p className="max-w-md text-[14px] leading-6 text-[var(--text-3)]">
                Create a link from a conversation in the inbox, or add products to your catalog first so the amount
                fills in automatically.
              </p>
              <Link
                to={catalogLink}
                className="mt-1 text-[13px] text-[var(--accent)] underline underline-offset-2"
              >
                Open catalog
              </Link>
            </div>
          ) : (
            <>
              <ul className="flex flex-col sm:hidden">
                {rows.map((row) => (
                  <li key={row._id} className="flex flex-col gap-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-medium">{row.customer}</p>
                      {statusChip(row.status)}
                    </div>
                    <p className="text-[13px] text-[var(--text-2)]">
                      {row.productName ?? "Custom amount"} · {formatRelative(row.createdAt)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular text-[15px] font-semibold">{formatNaira(row.amountKobo)}</span>
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] underline underline-offset-2"
                      >
                        Open link
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead>
                    <tr className="text-[12px] text-[var(--text-3)]">
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">Amount</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Created</th>
                      <th className="px-4 py-3 font-medium"><span className="sr-only">Link</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row._id} className="align-top">
                        <td className="px-4 py-3 font-medium">{row.customer}</td>
                        <td className="px-4 py-3 text-[var(--text-2)]">{row.productName ?? "Custom amount"}</td>
                        <td className="tabular px-4 py-3">{formatNaira(row.amountKobo)}</td>
                        <td className="px-4 py-3">{statusChip(row.status)}</td>
                        <td className="px-4 py-3 text-[13px] text-[var(--text-3)]">{formatRelative(row.createdAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[13px] text-[var(--accent)] underline underline-offset-2"
                          >
                            Open
                            <ExternalLink size={13} aria-hidden="true" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">Paystack</h2>
              <Chip tone={settings.configured ? "success" : "neutral"}>
                {settings.configured ? "Connected" : "Not connected"}
              </Chip>
            </div>
            <p className="text-[13px] leading-5 text-[var(--text-2)]">
              Paste your Paystack secret key. It is encrypted before storage and checked with a test call first.
              Payment links use your own Paystack account.
            </p>
            {!canEdit ? (
              <p className="text-[13px] text-[var(--text-3)]">Ask an admin to connect Paystack.</p>
            ) : (
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void connect();
                }}
              >
                <label htmlFor="paystack-key" className="text-[12px] text-[var(--text-2)]">
                  {settings.configured ? "Replace secret key" : "Secret key"}
                </label>
                <Input
                  id="paystack-key"
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="sk_test_…"
                  className="h-10 text-[14px]"
                />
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
                <div>
                  <Button type="submit" size="sm" disabled={busy}>
                    {busy ? "Checking key…" : settings.configured ? "Update key" : "Connect Paystack"}
                  </Button>
                </div>
              </form>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
            <h2 className="text-[16px] font-semibold">Callback info</h2>
            <p className="text-[13px] leading-5 text-[var(--text-2)]">
              Add this webhook URL in your Paystack dashboard so paid links change to Paid here.
            </p>
            <code className="block break-all rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 py-2.5 text-[12px] text-[var(--text-1)]">
              {webhookUrl}
            </code>
            <p className="text-[12px] leading-5 text-[var(--text-3)]">
              Paystack sends the customer to its hosted payment page, then returns them to your receipt page. Parley
              marks the link paid when Paystack confirms the charge.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
