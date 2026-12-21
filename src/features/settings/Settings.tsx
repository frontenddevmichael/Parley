import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useConvex, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { FileUp } from "@/components/icons";

const TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Europe/London",
  "America/New_York",
];

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-[var(--text-2)]">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function Settings() {
  const current = useQuery(api.workspaces.current);
  const me = useQuery(api.users.me);
  const workspaceId = current?.workspace._id;
  const branding = useQuery(
    api.agency.brandingSettings,
    workspaceId ? { workspaceId } : "skip",
  );
  const convex = useConvex();
  const updateWorkspace = useMutation(api.workspaces.update);
  const setThemeMutation = useMutation(api.users.setTheme);
  const updateNotify = useMutation(api.users.updateNotify);
  const setBranding = useMutation(api.agency.setBranding);
  const generateUploadUrl = useMutation(api.agency.generateBrandingLogoUploadUrl);
  const requestDeletion = useMutation(api.workspaces.requestDeletion);
  const { theme, setTheme } = useTheme();

  // Workspace form
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const [avgOrder, setAvgOrder] = useState("");
  const [wsSaving, setWsSaving] = useState(false);
  const [wsSaved, setWsSaved] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);

  // Notification form
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(false);
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [notifySaving, setNotifySaving] = useState(false);
  const [notifySaved, setNotifySaved] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);

  // White-label form
  const [brandName, setBrandName] = useState("");
  const [brandAccent, setBrandAccent] = useState("");
  const [brandDomain, setBrandDomain] = useState("");
  const [logoStorageId, setLogoStorageId] = useState<string | null>(null);
  const [logoRemoved, setLogoRemoved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandSaved, setBrandSaved] = useState(false);
  const [brandError, setBrandError] = useState<string | null>(null);

  // Data form
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (current && me && branding && !loaded) {
      setName(current.workspace.name);
      setTimezone(current.workspace.timezone);
      setAvgOrder(
        current.workspace.avgOrderValueKobo
          ? String(current.workspace.avgOrderValueKobo / 100)
          : "",
      );
      setNotifyEmail(me.notify.email);
      setNotifyWhatsapp(me.notify.whatsapp);
      setNotifyInApp(me.notify.inApp);
      setWhatsappNumber(me.whatsappNumber ?? "");
      setBrandName(branding.branding?.name ?? "");
      setBrandAccent(branding.branding?.accent ?? "");
      setBrandDomain(branding.branding?.customDomain ?? "");
      setLogoStorageId(null);
      setLogoRemoved(false);
      setLoaded(true);
    }
  }, [current, me, branding, loaded]);

  if (current === undefined || me === undefined || branding === undefined) {
    return <Skeleton className="h-[520px] w-full" />;
  }
  if (!workspaceId) {
    return (
      <p className="text-[14px] text-[var(--text-3)]">
        Sign out and sign in again to create your workspace.
      </p>
    );
  }

  const isOwner = current.role === "owner";
  const canManage = isOwner || current.role === "admin";
  const whiteLabel = branding.whiteLabelAllowed;
  const currentLogoUrl = branding.branding?.logoUrl ?? null;

  const saveWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    if (wsSaving) return;
    setWsError(null);
    setWsSaved(false);
    setWsSaving(true);
    try {
      if (avgOrder.trim() !== "") {
        const amount = Number(avgOrder);
        if (!Number.isFinite(amount) || amount < 0) {
          throw new Error("Enter a Naira amount of 0 or more.");
        }
        await updateWorkspace({
          workspaceId,
          name,
          timezone,
          avgOrderValueKobo: Math.round(amount * 100),
        });
      } else {
        await updateWorkspace({ workspaceId, name, timezone, avgOrderValueKobo: 0 });
      }
      setWsSaved(true);
    } catch (err) {
      setWsError(err instanceof Error ? err.message : "Could not save the workspace.");
    } finally {
      setWsSaving(false);
    }
  };

  const chooseTheme = async (choice: ThemeChoice) => {
    setTheme(choice);
    try {
      await setThemeMutation({ theme: choice });
    } catch {
      // The local theme still applies for this browser.
    }
  };

  const saveNotify = async (event: FormEvent) => {
    event.preventDefault();
    if (notifySaving) return;
    setNotifyError(null);
    setNotifySaved(false);
    setNotifySaving(true);
    try {
      await updateNotify({
        email: notifyEmail,
        whatsapp: notifyWhatsapp,
        inApp: notifyInApp,
        whatsappNumber,
      });
      setNotifySaved(true);
    } catch (err) {
      setNotifyError(err instanceof Error ? err.message : "Could not save your notifications.");
    } finally {
      setNotifySaving(false);
    }
  };

  const uploadLogo = async (file: File) => {
    setBrandError(null);
    setBrandSaved(false);
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({ workspaceId });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Could not upload the logo.");
      const { storageId } = (await response.json()) as { storageId: string };
      setLogoStorageId(storageId);
      setLogoRemoved(false);
    } catch (err) {
      setBrandError(err instanceof Error ? err.message : "Could not upload the logo.");
    } finally {
      setUploading(false);
    }
  };

  const saveBranding = async (event: FormEvent) => {
    event.preventDefault();
    if (brandSaving) return;
    setBrandError(null);
    setBrandSaved(false);
    setBrandSaving(true);
    try {
      await setBranding({
        workspaceId,
        name: brandName,
        accent: brandAccent,
        customDomain: brandDomain,
        ...(logoStorageId ? { logoStorageId: logoStorageId as never } : {}),
        ...(logoRemoved ? { removeLogo: true } : {}),
      });
      setLogoStorageId(null);
      setBrandSaved(true);
    } catch (err) {
      setBrandError(err instanceof Error ? err.message : "Could not save the branding.");
    } finally {
      setBrandSaving(false);
    }
  };

  const exportData = async () => {
    if (exporting) return;
    setExportError(null);
    setExporting(true);
    try {
      const data = await convex.query(api.workspaces.exportData, { workspaceId });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `parley-${current.workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not export the workspace data.");
    } finally {
      setExporting(false);
    }
  };

  const submitDelete = async (event: FormEvent) => {
    event.preventDefault();
    if (deleting) return;
    setDeleteError(null);
    setDeleteMessage(null);
    setDeleting(true);
    try {
      await requestDeletion({ workspaceId, confirmName });
      setDeleteMessage(
        "Deletion request recorded. We will email the owner before any data is removed.",
      );
      setConfirmName("");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not record the deletion request.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Settings</h1>
        <p className="mt-1 text-[13px] text-[var(--text-2)]">
          Workspace details, your notifications, appearance, branding and data.
        </p>
      </div>

      {!canManage && (
        <p className="text-[13px] text-[var(--text-3)]">
          Only owners and admins can change workspace settings and branding.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Workspace" description="How this workspace is named and counted.">
          <form onSubmit={(e) => void saveWorkspace(e)} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              Workspace name
              <Input
                required
                value={name}
                disabled={!canManage}
                onChange={(e) => setName(e.target.value)}
                aria-label="Workspace name"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              Timezone
              <select
                value={timezone}
                disabled={!canManage}
                onChange={(e) => setTimezone(e.target.value)}
                aria-label="Timezone"
                className="h-10 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[14px] text-[var(--text-1)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {Array.from(new Set([timezone, ...TIMEZONES])).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              Average order value{" "}
              <span className="font-normal text-[var(--text-3)]">(Naira, optional)</span>
              <Input
                inputMode="decimal"
                value={avgOrder}
                disabled={!canManage}
                onChange={(e) => setAvgOrder(e.target.value)}
                placeholder="15000"
                aria-label="Average order value"
              />
            </label>
            {wsError && (
              <p
                role="alert"
                className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
              >
                {wsError}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!canManage || wsSaving}>
                {wsSaving ? "Saving…" : "Save workspace"}
              </Button>
              {wsSaved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
            </div>
          </form>
        </Section>

        <Section title="Appearance" description="Theme for this account.">
          <div className="flex flex-wrap gap-2">
            {THEMES.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => void chooseTheme(option.value)}
                className={
                  theme === option.value
                    ? "rounded-[var(--r-sm)] bg-[var(--accent-soft)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent)]"
                    : "rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3.5 py-2 text-[13px] text-[var(--text-2)]"
                }
                aria-pressed={theme === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Notifications" description="How Parley tells you about handoffs.">
          <form onSubmit={(e) => void saveNotify(e)} className="flex flex-col gap-3">
            <label className="flex items-center justify-between gap-3 text-[13px] font-medium">
              Email alerts
              <input
                type="checkbox"
                checked={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.checked)}
                aria-label="Email alerts"
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-[13px] font-medium">
              In-app alerts
              <input
                type="checkbox"
                checked={notifyInApp}
                onChange={(e) => setNotifyInApp(e.target.checked)}
                aria-label="In-app alerts"
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-[13px] font-medium">
              WhatsApp alerts
              <input
                type="checkbox"
                checked={notifyWhatsapp}
                onChange={(e) => setNotifyWhatsapp(e.target.checked)}
                aria-label="WhatsApp alerts"
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              WhatsApp number
              <Input
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+234 801 234 5678"
                aria-label="WhatsApp number"
              />
            </label>
            {notifyError && (
              <p
                role="alert"
                className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
              >
                {notifyError}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={notifySaving}>
                {notifySaving ? "Saving…" : "Save notifications"}
              </Button>
              {notifySaved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
            </div>
          </form>
        </Section>
      </div>

      <Section
        title="White-label branding"
        description="Show your own brand in the widget footer and on shared client reports."
      >
        {!whiteLabel ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3.5 py-3 text-[13px] leading-5 text-[var(--text-2)]">
            <Chip tone="warn">Growth plan</Chip>
            <span>White-label branding is available on the Growth plan.</span>
            <Link
              to="/app/billing"
              className="text-[13px] text-[var(--accent)] underline underline-offset-2"
            >
              See plans in Billing
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void saveBranding(e)} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                Brand name
                <Input
                  required
                  value={brandName}
                  disabled={!canManage}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Ada Beauty"
                  aria-label="Brand name"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                Accent color{" "}
                <span className="font-normal text-[var(--text-3)]">(hex, optional)</span>
                <Input
                  value={brandAccent}
                  disabled={!canManage}
                  onChange={(e) => setBrandAccent(e.target.value)}
                  placeholder="#0E8F63"
                  aria-label="Brand accent color"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                Custom domain{" "}
                <span className="font-normal text-[var(--text-3)]">(optional)</span>
                <Input
                  value={brandDomain}
                  disabled={!canManage}
                  onChange={(e) => setBrandDomain(e.target.value)}
                  placeholder="chat.adabeauty.com"
                  aria-label="Custom domain"
                />
              </label>
              <div className="flex flex-col gap-1.5 text-[13px] font-medium">
                Logo
                <div className="flex flex-wrap items-center gap-2">
                  {currentLogoUrl && !logoRemoved && logoStorageId === null && (
                    <img
                      src={currentLogoUrl}
                      alt="Current brand logo"
                      className="h-9 w-9 rounded-[var(--r-sm)] object-cover"
                    />
                  )}
                  <label className="cursor-pointer rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 py-2 text-[13px] text-[var(--text-1)]">
                    {uploading ? "Uploading…" : logoStorageId ? "Logo ready" : "Upload logo"}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={!canManage || uploading}
                      className="sr-only"
                      aria-label="Logo file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadLogo(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {(currentLogoUrl || logoStorageId) && !logoRemoved && (
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => {
                        setLogoStorageId(null);
                        setLogoRemoved(true);
                      }}
                      className="cursor-pointer border-0 bg-transparent text-[12px] text-[var(--accent)] underline underline-offset-2"
                    >
                      Remove logo
                    </button>
                  )}
                  {logoRemoved && (
                    <span className="text-[12px] font-normal text-[var(--text-3)]">
                      Logo removed on save.
                    </span>
                  )}
                </div>
              </div>
            </div>
            {brandError && (
              <p
                role="alert"
                className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
              >
                {brandError}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!canManage || brandSaving || uploading}>
                {brandSaving ? "Saving…" : "Save branding"}
              </Button>
              {brandSaved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
            </div>
          </form>
        )}
      </Section>

      <Section title="Data" description="Export or request deletion of this workspace's data.">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={!canManage || exporting}
              onClick={() => void exportData()}
            >
              <FileUp size={16} aria-hidden="true" />
              {exporting ? "Preparing export…" : "Export data"}
            </Button>
            <span className="text-[12px] text-[var(--text-3)]">
              Downloads workspace details, bots, facts and members as JSON.
            </span>
          </div>
          {exportError && (
            <p
              role="alert"
              className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
            >
              {exportError}
            </p>
          )}
          {isOwner ? (
            <form
              onSubmit={(e) => void submitDelete(e)}
              className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3.5"
            >
              <p className="text-[13px] font-medium">Delete workspace data</p>
              <p className="text-[12px] leading-5 text-[var(--text-2)]">
                Type <span className="font-medium text-[var(--text-1)]">{current.workspace.name}</span>{" "}
                to request deletion. We confirm by email before anything is removed.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder="Workspace name"
                  aria-label="Confirm workspace name"
                  className="sm:flex-1"
                />
                <Button type="submit" variant="secondary" disabled={deleting || !confirmName.trim()}>
                  {deleting ? "Sending…" : "Request deletion"}
                </Button>
              </div>
              {deleteError && (
                <p
                  role="alert"
                  className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
                >
                  {deleteError}
                </p>
              )}
              {deleteMessage && (
                <p
                  role="status"
                  className="rounded-[var(--r-md)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] leading-5 text-[var(--text-2)]"
                >
                  {deleteMessage}
                </p>
              )}
            </form>
          ) : (
            <p className="text-[12px] text-[var(--text-3)]">
              Only the workspace owner can request deletion.
            </p>
          )}
        </div>
      </Section>
    </div>
  );
}
