import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, Navigate } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Bell,
  Bot,
  ChevronsUpDown,
  ChevronsLeft,
  ChevronsRight,
  Home,
  Inbox,
  LayoutGrid,
  MessageCircleQuestion,
  MoreHorizontal,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  X,
  Moon,
  Sun,
  LogOut,
  History,
  BookOpen,
  Microphone,
  Flask,
  Folder,
  SealCheck,
  Smiley,
  ListChecks,
  Browser,
  Plugs,
  CurrencyNgn,
  Wallet,
  Gauge,
} from "@/components/icons";
import { BlurFade, Reveal, Stagger } from "@/components/motion/Reveal";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/Skeleton";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Donut } from "@/components/charts/ChartKit";

type NavItem = {
  label: string;
  icon: typeof Home;
  to?: string;
  ready: boolean;
};

const PRIMARY_NAV: NavItem[] = [
  { label: "Overview", icon: Home, to: "/app", ready: true },
  { label: "Ask Parley", icon: Sparkles, to: "/app/ask", ready: true },
  { label: "Inbox", icon: Inbox, to: "/app/inbox", ready: true },
  { label: "Unanswered", icon: MessageCircleQuestion, to: "/app/unanswered", ready: true },
  { label: "Templates", icon: LayoutGrid, to: "/app/templates", ready: true },
  { label: "Insights", icon: TrendingUp, to: "/app/insights", ready: true },
  { label: "Ledger", icon: History, to: "/app/activity", ready: true },
  { label: "Payments", icon: CurrencyNgn, to: "/app/payments", ready: true },
  { label: "Leads", icon: Users, to: "/app/leads", ready: true },
  { label: "Billing", icon: Wallet, to: "/app/billing", ready: true },
  { label: "Team", icon: Users, to: "/app/team", ready: true },
  { label: "Clients", icon: Folder, to: "/app/clients", ready: true },
  { label: "Settings", icon: Gauge, to: "/app/settings", ready: true },
];

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Essentials", items: PRIMARY_NAV.slice(0, 5) },
  { label: "Analyze", items: PRIMARY_NAV.slice(5) },
];

function initials(name: string | null | undefined): string {
  if (!name) return "P";
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "P") + (parts[1]?.[0] ?? "").toUpperCase();
}

export function AppShell() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const me = useQuery(api.users.me);
  const { signOut } = useAuthActions();
  const { theme, setTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("parley.sidebarCollapsed") === "1";
    } catch {
      return false;
    }
  });
  const [labelsVisible, setLabelsVisible] = useState(() => {
    try {
      return localStorage.getItem("parley.sidebarCollapsed") !== "1";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    if (sidebarCollapsed) {
      setLabelsVisible(false);
    } else {
      const timer = window.setTimeout(() => setLabelsVisible(true), 160);
      return () => window.clearTimeout(timer);
    }
  }, [sidebarCollapsed]);
  const toggleSidebar = () => {
    setSidebarCollapsed((v) => {
      const next = !v;
      try {
        localStorage.setItem("parley.sidebarCollapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [paletteQuery, setPaletteQuery] = useState("");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [usageDismissed, setUsageDismissed] = useState(() => {
    try {
      return localStorage.getItem("parley.usageDismissed") === "1";
    } catch {
      return false;
    }
  });

  const workspaceId = current?.workspace._id;
  const usage = useQuery(api.usage.forWorkspace, workspaceId ? { workspaceId } : "skip");
  const workspaces = useQuery(api.workspaces.listMine);
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const inboxCount = useQuery(api.conversations.needsCount, workspaceId ? { workspaceId } : "skip");
  const unansweredCount = useQuery(api.unanswered.workspaceOpenCount, workspaceId ? { workspaceId } : "skip");
  const notifications = useQuery(api.notifications.list, workspaceId ? { workspaceId } : "skip");
  const unreadNotifications = useQuery(api.notifications.unreadCount, workspaceId ? { workspaceId } : "skip");
  const markNotificationRead = useMutation(api.notifications.markRead);
  const markAllNotificationsRead = useMutation(api.notifications.markAllRead);
  const botIdMatch = location.pathname.match(/\/app\/bots\/([^/]+)/);
  const activeBotId = botIdMatch ? botIdMatch[1] : null;
  const activeBot = useQuery(api.bots.get, activeBotId ? { botId: activeBotId as never } : "skip");
  const setDefault = useMutation(api.workspaces.setDefault);
  const paletteResults = useQuery(
    api.search.palette,
    paletteOpen && workspaceId ? { workspaceId, query: paletteQuery } : "skip",
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (event.key === "/" && !paletteOpen) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setSwitcherOpen(false);
        setMoreOpen(false);
        setNotificationsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate("/login");
  }, [signOut, navigate]);

  const dismissUsage = () => {
    setUsageDismissed(true);
    try {
      localStorage.setItem("parley.usageDismissed", "1");
    } catch {
      // Ignore storage failures.
    }
  };

  const pageLabel = useMemo(() => {
    const path = location.pathname;
    if (path === "/app") return "Overview";
    if (path.startsWith("/app/ask")) return "Ask Parley";
    if (path.startsWith("/app/insights")) return "Insights";
    if (path.startsWith("/app/activity")) return "Ledger";
    if (path.startsWith("/app/payments")) return "Payments";
    if (path.startsWith("/app/billing")) return "Billing";
    if (path.startsWith("/app/team")) return "Team";
    if (path.startsWith("/app/clients")) return "Clients";
    if (path.startsWith("/app/settings")) return "Settings";
    if (path.startsWith("/app/leads")) return "Leads";
    if (path.startsWith("/app/inbox")) return "Inbox";
    if (path.startsWith("/app/unanswered")) return "Unanswered";
    if (path.startsWith("/app/templates")) return "Templates";
    if (path.endsWith("/sandbox")) return "Sandbox";
    if (path.endsWith("/interview")) return "Interview";
    if (path.endsWith("/personality")) return "Personality";
    if (path.endsWith("/rules")) return "Rules";
    if (path.endsWith("/catalog")) return "Catalog";
    if (path.endsWith("/widget")) return "Widget";
    if (path.endsWith("/channels")) return "Channels";
    if (path.endsWith("/sources/new")) return "Add sources";
    if (path.includes("/knowledge")) return "Knowledge";
    if (path === "/app/bots") return "Bots";
    if (path.startsWith("/app/bots")) return "Bots";
    return "Parley";
  }, [location.pathname]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen bg-[var(--bg-canvas)]">
        <div className="hidden w-[264px] flex-col gap-4 bg-[var(--bg-sidebar)] p-4 md:flex">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="flex-1 p-8">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="mt-6 h-32 w-full" />
        </div>
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const cycleTheme = () => {
    const next: ThemeChoice = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(next);
  };

  const firstName = me?.name?.split(/\s+/)[0] ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <ConnectionBanner />
      <div className="flex flex-1">
        {/* Desktop sidebar */}
        <aside className={cn("hidden shrink-0 flex-col gap-4 bg-[var(--bg-sidebar)] px-3 pb-4 pt-3 md:flex no-scrollbar transition-[width] duration-300 ease-[var(--ease)] overflow-x-hidden", sidebarCollapsed ? "w-[72px]" : "w-[252px]", "h-screen sticky top-0 overflow-y-auto")}>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-3)] hover:bg-[var(--bg-surface-2)]"
          >
            {sidebarCollapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              aria-expanded={switcherOpen}
              aria-label="Switch workspace"
              title={sidebarCollapsed ? "Switch workspace" : undefined}
              className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--r-md)] border-0 bg-[var(--bg-surface)] px-3 py-2.5 text-left shadow-[var(--sh-1)]", sidebarCollapsed && "justify-center px-2")}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-xs)] bg-[var(--ink)] text-[12px] font-semibold text-[var(--ink-text)]">
                {current ? initials(current.workspace.name) : "P"}
              </span>
              {labelsVisible && (
                <>
                  <span className="min-w-0 flex-1">
                    {current ? (
                      <>
                        <span className="block truncate text-[14px] font-semibold leading-5">{current.workspace.name}</span>
                        <span className="block truncate text-[12px] leading-4 text-[var(--text-3)]">
                          {current.role === "owner" ? "Owner" : current.role}
                        </span>
                      </>
                    ) : (
                      <Skeleton className="h-8 w-full" />
                    )}
                  </span>
                  <ChevronsUpDown size={16} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                </>
              )}
            </button>
            {switcherOpen && (
              <div
                role="menu"
                className="absolute left-0 right-0 top-full z-30 mt-2 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-2 shadow-[var(--sh-2)]"
              >
                {(workspaces ?? []).map((w) => (
                  <button
                    key={w._id}
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      await setDefault({ workspaceId: w._id });
                      setSwitcherOpen(false);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-xs)] border-0 bg-transparent px-2 py-2 text-left text-[14px] hover:bg-[var(--bg-surface-2)]",
                      w._id === workspaceId && "bg-[var(--bg-surface-2)] font-medium",
                    )}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-[var(--r-xs)] bg-[var(--bg-sunken)] text-[11px] font-semibold">
                      {initials(w.name)}
                    </span>
                    <span className="truncate">{w.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    navigate("/app/clients");
                    setSwitcherOpen(false);
                  }}
                  className="mt-1 w-full cursor-pointer rounded-[var(--r-xs)] border-0 bg-transparent px-2 py-2 text-left text-[13px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
                >
                  {current?.workspace.kind === "agency" ? "Manage clients" : "Create an agency workspace"}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search"
            title={sidebarCollapsed ? "Search" : undefined}
            className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface)] px-3 py-2.5 text-left text-[14px] text-[var(--text-3)]", sidebarCollapsed && "justify-center px-2")}
          >
            <Search size={17} strokeWidth={1.5} aria-hidden="true" />
            {labelsVisible && (
              <>
                <span className="flex-1">Search</span>
                <kbd className="rounded-[var(--r-xs)] bg-[var(--bg-surface-2)] px-1.5 py-0.5 text-[11px] text-[var(--text-3)]">⌘K</kbd>
              </>
            )}
          </button>

          <nav aria-label="Primary" className="flex flex-col gap-3">
            <Stagger className="flex flex-col gap-4" gap={0.04}>
              {NAV_GROUPS.map((group) => (
                <div key={group.label} className="flex flex-col gap-1">
                  {labelsVisible && (
                    <Reveal>
                      <span className="block px-3 pb-1 pt-1 text-[11px] tracking-[0.08em] text-[var(--text-3)] uppercase">{group.label}</span>
                    </Reveal>
                  )}
                  {group.items.map((item) => (
                    <Reveal key={item.label}>
                      <SidebarRow
                        item={item}
                        active={
                          item.to === "/app"
                            ? location.pathname === "/app"
                            : item.to
                              ? location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
                              : false
                        }
                        collapsed={sidebarCollapsed}
                        badge={item.label === "Inbox" ? inboxCount ?? 0 : item.label === "Unanswered" ? unansweredCount ?? 0 : 0}
                        onNavigate={(to) => navigate(to)}
                      />
                    </Reveal>
                  ))}
                </div>
              ))}
            </Stagger>
          </nav>

          <div className="mx-2" />

          <div className="flex flex-col gap-1">
            {labelsVisible && (
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="text-[11px] tracking-[0.08em] text-[var(--text-3)] uppercase">Bots</span>
                <button
                  type="button"
                  disabled
                  aria-label="New bot"
                  className="cursor-not-allowed rounded-[var(--r-xs)] border-0 bg-transparent p-1 text-[var(--text-3)]"
                >
                  <Bot size={16} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            )}
            {(bots ?? []).length === 0 && labelsVisible ? (
              <p className="px-3 pb-2 text-[13px] leading-5 text-[var(--text-3)]">
                No bots yet.{" "}
                <Link to="/onboarding" className="text-[var(--accent)] underline underline-offset-2">
                  Set up a bot
                </Link>
              </p>
            ) : (
              (bots ?? []).map((bot) => {
                const isActiveBot = bot._id === activeBotId;
                return (
                  <div key={bot._id} className="flex flex-col gap-1">
                    <Link
                      to={`/app/bots/${bot._id}/knowledge`}
                      title={sidebarCollapsed ? bot.name : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-[14px]",
                        isActiveBot
                          ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]"
                          : "text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]",
                      )}
                    >
                      <Bot size={16} strokeWidth={1.5} aria-hidden="true" />
                      {labelsVisible && <span className="truncate">{bot.name}</span>}
                    </Link>
                    {isActiveBot && labelsVisible && (
                      <div className="ml-4 flex flex-col gap-1 pl-2">
                        <Link to={`/app/bots/${bot._id}/knowledge`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname.startsWith(`/app/bots/${bot._id}/knowledge`) ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <BookOpen size={15} aria-hidden="true" />                          Knowledge
                        </Link>
                        <Link to={`/app/bots/${bot._id}/interview`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/interview` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <Microphone size={15} aria-hidden="true" />                          Interview
                        </Link>
                        <Link to={`/app/bots/${bot._id}/sandbox`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/sandbox` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <Flask size={15} aria-hidden="true" />                          Sandbox
                        </Link>
                        <Link to={`/app/bots/${bot._id}/review`} className="flex items-center justify-between rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]">
                          <span className="flex items-center gap-2"><SealCheck size={15} aria-hidden="true" />Review</span>
                          {activeBot && activeBot.counts.reviewQueue > 0 && (
                            <span className="tabular rounded-full bg-[var(--accent-soft)] px-1.5 text-[11px] font-medium text-[var(--accent)]">
                              {activeBot.counts.reviewQueue}
                            </span>
                          )}
                        </Link>
                        <Link to={`/app/bots/${bot._id}/personality`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/personality` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <Smiley size={15} aria-hidden="true" />                          Personality
                        </Link>
                        <Link to={`/app/bots/${bot._id}/rules`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/rules` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <ListChecks size={15} aria-hidden="true" />                          Rules
                        </Link>
                        <Link to={`/app/bots/${bot._id}/catalog`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/catalog` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <LayoutGrid size={15} aria-hidden="true" />                          Catalog
                        </Link>
                        <Link to={`/app/bots/${bot._id}/widget`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/widget` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <Browser size={15} aria-hidden="true" />                          Widget
                        </Link>
                        <Link to={`/app/bots/${bot._id}/channels`} className={cn("flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] hover:bg-[var(--bg-surface-2)]", location.pathname === `/app/bots/${bot._id}/channels` ? "bg-[var(--bg-surface-2)] font-medium text-[var(--text-1)]" : "text-[var(--text-2)]")}>
                          <Plugs size={15} aria-hidden="true" />                          Channels
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex-1" />

          {!usageDismissed && usage && (
            !labelsVisible ? (
              <div className="flex justify-center" title={`${usage.conversations} of ${usage.limits?.conversations ?? "—"} conversations`}><div className="relative">
                {usage.limits?.conversations ? (
                  <Donut
                    size={44}
                    segments={[
                      { name: "Used", value: usage.conversations, fill: "var(--ink)" },
                      { name: "Remaining", value: Math.max(0, (usage.limits?.conversations ?? 0) - usage.conversations), fill: "hatch" },
                    ]}
                  >
                    <span className="tabular text-[11px] font-medium leading-3">{usage.conversations}</span>
                  </Donut>
                ) : (
                  <span className="tabular text-[16px] font-light">{usage.conversations}</span>
                )}
                <button
                  type="button"
                  onClick={dismissUsage}
                  aria-label="Dismiss usage"
                  className="absolute -right-1 -top-1 cursor-pointer rounded-full bg-[var(--bg-surface)] p-0.5 text-[var(--text-3)]"
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </div></div>
            ) : (
              <div className="mx-1 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-semibold leading-5">Usage</p>
                  <button
                    type="button"
                    onClick={dismissUsage}
                    aria-label="Dismiss usage card"
                    className="cursor-pointer border-0 bg-transparent p-0.5 text-[var(--text-3)]"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  {usage.limits?.conversations ? (
                    <Donut
                      size={72}
                      segments={[
                        { name: "Used", value: usage.conversations, fill: "var(--ink)" },
                        { name: "Remaining", value: Math.max(0, (usage.limits?.conversations ?? 0) - usage.conversations), fill: "hatch" },
                      ]}
                    >
                      <span className="tabular text-[14px] font-medium leading-4">{usage.conversations}</span>
                    </Donut>
                  ) : (
                    <span className="tabular text-[22px] font-light">{usage.conversations}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] leading-4 text-[var(--text-2)]">
                      {usage.conversations} of {usage.limits?.conversations ?? "—"} conversations
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-[var(--text-3)]">
                      {usage.planName} plan · resets each month
                    </p>
                  </div>
                </div>
              </div>
            )
          )}

          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title={sidebarCollapsed ? "Sign out" : undefined}
              className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] border-0 bg-transparent px-3 py-2.5 text-left text-[14px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]", sidebarCollapsed && "justify-center px-2")}
            >
              <LogOut size={18} strokeWidth={1.5} aria-hidden="true" />
              {labelsVisible && "Sign out"}
            </button>
          </div>
        </aside>

        {/* Main area */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 bg-[var(--bg-canvas)]/90 shadow-[var(--sh-header)] backdrop-blur-md px-5 md:px-8">
            <div className="flex min-w-0 items-center gap-2 text-[14px]">
              <LayoutGrid size={16} strokeWidth={1.5} className="text-[var(--text-3)]" aria-hidden="true" />
              <span className="truncate font-medium">{current?.workspace.name ?? pageLabel}</span>
              <span className="text-[var(--text-3)]">›</span>
              <span className="truncate text-[var(--text-2)]">{pageLabel}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setNotificationsOpen((v) => !v)}
                aria-label={unreadNotifications ? `Notifications, ${unreadNotifications} unread` : "Notifications"}
                aria-expanded={notificationsOpen}
                className="relative cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
              >
                <Bell size={18} strokeWidth={1.5} aria-hidden="true" />
                {Boolean(unreadNotifications) && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Theme: ${theme}. Change theme`}
                className="cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
              >
                {theme === "dark" ? (
                  <Moon size={18} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Sun size={18} strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-32 pt-6 md:px-8 md:pb-10 md:pt-8">
            <InstallPrompt />
            <BlurFade key={location.pathname}>
              <Outlet context={{ firstName }} />
            </BlurFade>
          </main>
        </div>
      </div>

      {/* Notifications popover */}
      {notificationsOpen && workspaceId && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setNotificationsOpen(false)}
          aria-hidden="true"
        />
      )}
      {notificationsOpen && workspaceId && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed right-3 top-14 z-50 w-80 max-w-[calc(100vw-24px)] rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-3 shadow-[var(--sh-2)]"
        >
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[15px] font-semibold">Notifications</h2>
            <button
              type="button"
              onClick={() => void markAllNotificationsRead({ workspaceId })}
              className="cursor-pointer border-0 bg-transparent p-1 text-[12px] text-[var(--accent)] underline underline-offset-2"
            >
              Mark all read
            </button>
          </div>
          <div className="mt-2 max-h-[360px] overflow-y-auto">
            {(notifications ?? []).length === 0 ? (
              <p className="p-2 text-[13px] text-[var(--text-3)]">No notifications yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {(notifications ?? []).slice(0, 12).map((item) => (
                  <li key={item._id}>
                    <Link
                      to={item.href}
                      onClick={() => {
                        void markNotificationRead({ notificationId: item._id });
                        setNotificationsOpen(false);
                      }}
                      className={cn(
                        "block rounded-[var(--r-sm)] px-2.5 py-2 hover:bg-[var(--bg-surface-2)]",
                        !item.readAt && "bg-[var(--bg-surface-2)]/60",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        {!item.readAt && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />}
                        <span className="text-[13px] font-medium">{item.title}</span>
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-5 text-[var(--text-2)]">{item.body}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 flex items-center justify-between rounded-full bg-[var(--bg-surface)]/85 px-2 py-1.5 shadow-[var(--sh-2)] backdrop-blur md:hidden"
      >
        <MobileTab label="Home" icon={Home} active={location.pathname === "/app"} onClick={() => navigate("/app")} />
        <MobileTab label="Inbox" icon={Inbox} active={location.pathname.startsWith("/app/inbox")} onClick={() => navigate("/app/inbox")} />
        <MobileTab label="Ask" icon={Sparkles} active={location.pathname.startsWith("/app/ask")} onClick={() => navigate("/app/ask")} />
        <MobileTab
          label="Knowledge"
          icon={LayoutGrid}
          active={location.pathname.includes("/knowledge")}
          onClick={() => navigate(activeBotId ? `/app/bots/${activeBotId}/knowledge` : "/app/bots")}
        />
        <MobileTab label="More" icon={MoreHorizontal} active={false} onClick={() => setMoreOpen(true)} />
      </nav>

      {/* Command palette */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          onClick={() => setPaletteOpen(false)}
        >
          <div className="w-full max-w-lg rounded-[var(--r-xl)] bg-[var(--bg-surface)] p-3 shadow-[var(--sh-2)]" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={paletteQuery}
              onChange={(event) => setPaletteQuery(event.target.value)}
              placeholder="Search screens, bots, facts, conversations, actions"
              aria-label="Search"
              className="h-11 w-full rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3.5 text-[15px] text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none"
            />
            <div className="mt-2 max-h-[60vh] overflow-y-auto px-1 pb-1">
              {(() => {
                const q = paletteQuery.trim().toLowerCase();
                const screens = [
                  { label: "Overview", to: "/app" },
                  { label: "Ask Parley", to: "/app/ask" },
                  { label: "Inbox", to: "/app/inbox" },
                  { label: "Unanswered", to: "/app/unanswered" },
                  { label: "Insights", to: "/app/insights" },
                  { label: "Ledger", to: "/app/activity" },
                  { label: "Payments", to: "/app/payments" },
                  { label: "Leads", to: "/app/leads" },
                  { label: "Billing", to: "/app/billing" },
                  { label: "Team", to: "/app/team" },
                  { label: "Clients", to: "/app/clients" },
                  { label: "Settings", to: "/app/settings" },
                  { label: "Bots", to: "/app/bots" },
                  { label: "Templates", to: "/app/templates" },
                  { label: "Add fact in Ask Parley", to: "/app/ask" },
                ].filter((screen) => !q || screen.label.toLowerCase().includes(q));
                const go = (to: string) => {
                  navigate(to);
                  setPaletteOpen(false);
                  setPaletteQuery("");
                };
                const rowClass = "flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] border-0 bg-transparent px-2 py-2 text-left text-[14px] hover:bg-[var(--bg-surface-2)]";
                const heading = "mt-3 px-2 text-[12px] font-medium text-[var(--text-3)] first:mt-0";
                return (
                  <>
                    {screens.length > 0 && (
                      <>
                        <p className={heading}>Screens and actions</p>
                        {screens.map((screen) => (
                          <button key={screen.label} type="button" onClick={() => go(screen.to)} className={rowClass}>
                            {screen.label}
                          </button>
                        ))}
                      </>
                    )}
                    {(paletteResults?.bots.length ?? 0) > 0 && (
                      <>
                        <p className={heading}>Bots</p>
                        {(paletteResults?.bots ?? []).map((bot) => (
                          <button key={bot._id} type="button" onClick={() => go(`/app/bots/${bot._id}/knowledge`)} className={rowClass}>
                            <Bot size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                            <span className="truncate">{bot.name}</span>
                          </button>
                        ))}
                      </>
                    )}
                    {(paletteResults?.facts.length ?? 0) > 0 && (
                      <>
                        <p className={heading}>Facts</p>
                        {(paletteResults?.facts ?? []).map((fact) => (
                          <button key={fact._id} type="button" onClick={() => go(`/app/bots/${fact.botId}/knowledge/f/${fact._id}`)} className={rowClass}>
                            <span className="min-w-0 flex-1 truncate">{fact.statement}</span>
                            <span className="shrink-0 text-[11px] text-[var(--text-3)]">{fact.category}</span>
                          </button>
                        ))}
                      </>
                    )}
                    {(paletteResults?.conversations.length ?? 0) > 0 && (
                      <>
                        <p className={heading}>Conversations</p>
                        {(paletteResults?.conversations ?? []).map((conv) => (
                          <button key={conv._id} type="button" onClick={() => go(`/app/inbox/${conv._id}`)} className={rowClass}>
                            <Inbox size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px]">{conv.label}</span>
                              <span className="block truncate text-[12px] text-[var(--text-3)]">{conv.preview}</span>
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                    {(paletteResults?.unanswered.length ?? 0) > 0 && (
                      <>
                        <p className={heading}>Unanswered</p>
                        {(paletteResults?.unanswered ?? []).map((item) => (
                          <button key={item._id} type="button" onClick={() => go("/app/unanswered")} className={rowClass}>
                            <MessageCircleQuestion size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">{item.question}</span>
                            <span className="shrink-0 text-[11px] text-[var(--text-3)]">{item.count}×</span>
                          </button>
                        ))}
                      </>
                    )}
                    {screens.length === 0 &&
                      (paletteResults?.bots.length ?? 0) === 0 &&
                      (paletteResults?.facts.length ?? 0) === 0 &&
                      (paletteResults?.conversations.length ?? 0) === 0 &&
                      (paletteResults?.unanswered.length ?? 0) === 0 && (
                        <p className="px-2 py-4 text-[13px] text-[var(--text-3)]">No matches. Try a bot name, a fact, or a customer question.</p>
                      )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* More sheet (mobile) + notifications placeholder */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-start md:justify-end md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="More"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-[var(--r-xl)] bg-[var(--bg-surface)] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[var(--sh-2)] md:mt-12 md:w-80 md:rounded-[var(--r-xl)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">{current?.workspace.name ?? "Workspace"}</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 flex flex-col gap-1">
              {[
                { label: "Insights", to: "/app/insights" },
                { label: "Ledger", to: "/app/activity" },
                { label: "Bots", to: "/app/bots" },
                { label: "Templates", to: "/app/templates" },
                { label: "Billing", to: "/app/billing" },
                { label: "Team", to: "/app/team" },
                { label: "Clients", to: "/app/clients" },
                { label: "Settings", to: "/app/settings" },
              ].map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    navigate(item.to);
                    setMoreOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-[var(--r-sm)] border-0 bg-transparent px-2 py-2.5 text-left text-[14px] hover:bg-[var(--bg-surface-2)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-col gap-1 pt-2">
              <button
                type="button"
                onClick={cycleTheme}
                className="flex items-center gap-2 rounded-[var(--r-sm)] border-0 bg-transparent px-2 py-2.5 text-left text-[14px] hover:bg-[var(--bg-surface-2)]"
              >
                <Sun size={16} strokeWidth={1.5} aria-hidden="true" /> Theme: {theme}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center gap-2 rounded-[var(--r-sm)] border-0 bg-transparent px-2 py-2.5 text-left text-[14px] hover:bg-[var(--bg-surface-2)]"
              >
                <LogOut size={16} strokeWidth={1.5} aria-hidden="true" /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarRow({
  item,
  active,
  badge = 0,
  collapsed = false,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  badge?: number;
  collapsed?: boolean;
  onNavigate: (to: string) => void;
}) {
  const Icon = item.icon;
  const content = (
    <>
      <Icon size={18} weight={active ? "duotone" : "light"} aria-hidden="true" />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {!collapsed && badge > 0 && (
        <span className="tabular rounded-full bg-[var(--accent-soft)] px-1.5 text-[11px] font-medium text-[var(--accent)]">
          {badge}
        </span>
      )}
      {collapsed && badge > 0 && (
        <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
      )}
    </>
  );
  const base = cn(
    "relative flex w-full items-center gap-3 rounded-[var(--r-sm)] px-3 py-2.5 text-left text-[14px] transition-colors",
    collapsed && "justify-center px-2",
  );
  if (!item.ready || !item.to) {
    return (
      <span
        aria-disabled="true"
        title="This screen arrives in a later phase"
        className={cn(base, "cursor-not-allowed text-[var(--text-3)]")}
      >
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => item.to && onNavigate(item.to)}
      title={collapsed ? item.label : undefined}
      className={cn(
        base,
        "cursor-pointer border-0",
        active
          ? collapsed
            ? "bg-[var(--ink)] font-medium text-[var(--ink-text)]"
            : "bg-[var(--bg-surface)] font-medium text-[var(--text-1)]"
          : "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]",
      )}
    >
      {content}
    </button>
  );
}

function MobileTab({
  label,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  icon: typeof Home;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border-0 px-3 text-[13px] font-medium",
        active
          ? "bg-[var(--ink)] text-[var(--ink-text)]"
          : "bg-transparent text-[var(--text-2)]",
      )}
    >
      <Icon size={18} strokeWidth={active ? 2 : 1.5} aria-hidden="true" />
      {active && <span>{label}</span>}
    </button>
  );
}

