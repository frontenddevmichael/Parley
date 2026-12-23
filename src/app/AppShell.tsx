import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, Navigate } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Bell,
  Bot,
  Home,
  Inbox,
  LayoutGrid,
  MessageCircleQuestion,
  MoreHorizontal,
  Search,
  Sparkles,
  TrendingUp,
  UserCircle,
  X,
  Moon,
  Sun,
  LogOut,
} from "@/components/icons";
import { BlurFade } from "@/components/motion/Reveal";
import { Avatar } from "@/components/ui/Avatar";
import { AskDock } from "@/features/ask/AskDock";
import { LedgerDialog } from "@/features/activity/LedgerDialog";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { useClerk } from "@clerk/react";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/Skeleton";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Sidebar } from "./sidebar/Sidebar";

type NavItem = {
  label: string;
  icon: typeof Home;
  to: string;
};

/** Primary destinations, shown as tabs in the top bar. */
const TAB_NAV: NavItem[] = [
  { label: "Overview", icon: Home, to: "/app" },
  { label: "Inbox", icon: Inbox, to: "/app/inbox" },
  { label: "Bots", icon: Bot, to: "/app/bots" },
  { label: "Insights", icon: TrendingUp, to: "/app/insights" },
];

function TabLink({ item, active, count = 0 }: { item: NavItem; active: boolean; count?: number }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      title={item.label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--r-xs)] px-2.5 text-[14px] no-underline transition-colors xl:h-9 xl:gap-2 xl:px-3",
        active
          ? "bg-[var(--bg-surface)] font-medium text-[var(--text-1)] shadow-[var(--sh-tab)]"
          : "text-[var(--text-2)] hover:bg-[var(--bg-surface)]/70 hover:text-[var(--text-1)]",
      )}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="sr-only xl:not-sr-only">{item.label}</span>
      {count > 0 && (
        <span className="tabular rounded-full bg-[var(--accent-soft)] px-1.5 text-[11px] font-medium text-[var(--accent)]">
          {count}
        </span>
      )}
    </Link>
  );
}

export function AppShell({ syncing = false }: { syncing?: boolean } = {}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Auth-gated queries stay skipped until Clerk has a Convex token, so the
  // shell can paint while sign-in is still resolving.
  const current = useQuery(api.workspaces.current, isAuthenticated ? {} : "skip");
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const { signOut } = useClerk();
  const { theme, setTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("parley.sidebarCollapsed") === "1";
    } catch {
      return false;
    }
  });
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
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const workspaceId = current?.workspace._id;
  const activeBotId = location.pathname.match(/\/app\/bots\/([^/]+)/)?.[1] ?? null;
  const inboxCount = useQuery(api.conversations.needsCount, workspaceId ? { workspaceId } : "skip");
  const notifications = useQuery(api.notifications.list, workspaceId ? { workspaceId } : "skip");
  const unreadNotifications = useQuery(api.notifications.unreadCount, workspaceId ? { workspaceId } : "skip");
  const markNotificationRead = useMutation(api.notifications.markRead);
  const markAllNotificationsRead = useMutation(api.notifications.markAllRead);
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
        setMoreOpen(false);
        setNotificationsOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen]);

  // Popovers never outlive the navigation that opened them.
  useEffect(() => {
    setUserMenuOpen(false);
    setNotificationsOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate("/login");
  }, [signOut, navigate]);

  const pageLabel = useMemo(() => {
    const path = location.pathname;
    if (path === "/app") return "Overview";
    if (path.startsWith("/app/insights")) return "Insights";
    if (path.startsWith("/app/activity")) return "Ledger";
    if (path.startsWith("/app/payments")) return "Payments";
    if (path.startsWith("/app/billing")) return "Billing";
    if (path.startsWith("/app/team")) return "Team";
    if (path.startsWith("/app/clients")) return "Clients";
    if (path.startsWith("/app/settings")) return "Settings";
    if (path.startsWith("/app/profile")) return "Profile";
    if (path.startsWith("/app/leads")) return "Leads";
    if (path.startsWith("/app/inbox")) return "Inbox";
    if (path.startsWith("/app/unanswered")) return "Unanswered";
    if (path.startsWith("/app/templates")) return "Templates";
    if (path.endsWith("/sandbox")) return "Sandbox";
    if (path.endsWith("/review")) return "Review";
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

  // While Clerk resolves (or syncClerk is still running) the shell paints
  // with its real chrome text and a skeleton in place of the page content.
  const pending = isLoading || syncing;
  if (!pending && !isAuthenticated) return <Navigate to="/login" replace />;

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
        <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />

        {/* Main area */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/90 shadow-[var(--sh-header)] backdrop-blur-md">
            <div className="relative flex h-14 items-center gap-3 px-5 md:px-8">
              <div className="hidden min-w-0 items-center gap-2 text-[14px] xl:flex">
                <LayoutGrid size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                <span className="truncate font-medium">{current?.workspace.name ?? pageLabel}</span>
                <span className="text-[var(--text-3)]">›</span>
                <span className="truncate text-[var(--text-2)]">{pageLabel}</span>
              </div>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Search"
                  title="Search (⌘K)"
                  className="hidden cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] lg:block"
                >
                  <Search size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen((v) => !v)}
                    aria-label={unreadNotifications ? `Notifications, ${unreadNotifications} unread` : "Notifications"}
                    aria-expanded={notificationsOpen}
                    aria-haspopup="dialog"
                    className="relative cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]"
                  >
                    <Bell size={18} strokeWidth={1.5} aria-hidden="true" />
                    {Boolean(unreadNotifications) && (
                      <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                    )}
                  </button>
                  {notificationsOpen && workspaceId && (
                    <BlurFade className="fixed right-3 top-14 z-30 w-80 max-w-[calc(100vw-24px)] rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-3 shadow-[var(--sh-dock)] md:absolute md:right-0 md:top-full md:mt-2">
                      <div role="dialog" aria-label="Notifications">
                        <div className="flex items-center justify-between px-1">
                          <h2 className="text-[15px] font-semibold">Notifications</h2>
                          <button
                            type="button"
                            onClick={() => void markAllNotificationsRead({ workspaceId })}
                            className="cursor-pointer border-0 bg-transparent p-1 text-[12px] text-[var(--text-2)] hover:text-[var(--text-1)]"
                          >
                            Mark all read
                          </button>
                        </div>
                        <div className="mt-2 max-h-[360px] overflow-y-auto">
                          {(notifications ?? []).length === 0 ? (
                            <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
                              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
                                <Bell size={18} aria-hidden="true" />
                              </span>
                              <p className="text-[14px] font-medium">You&apos;re all caught up</p>
                              <p className="text-[12px] leading-4 text-[var(--text-3)]">
                                Handoffs and invites show up here.
                              </p>
                            </div>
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
                        <div className="mt-1 border-t border-[var(--hairline)] pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              setLedgerOpen(true);
                            }}
                            className="w-full cursor-pointer rounded-[var(--r-xs)] border-0 bg-transparent px-2.5 py-2 text-left text-[12px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
                          >
                            View all activity
                          </button>
                        </div>
                      </div>
                    </BlurFade>
                  )}
                </div>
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
                <div className="relative ml-1">
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((v) => !v)}
                    aria-expanded={userMenuOpen}
                    aria-haspopup="menu"
                    aria-label={me?.name ? `Account menu for ${me.name}` : "Account menu"}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border-0 bg-[var(--bg-surface-2)] p-0 hover:text-[var(--text-1)]"
                  >
                    <Avatar name={me?.name ?? "Parley"} size={32} variant="beam" />
                  </button>
                  {userMenuOpen && (
                    <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-56 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-2 shadow-[var(--sh-2)]">
                      <div className="px-2 py-1.5">
                        <p className="truncate text-[14px] leading-5 font-medium text-[var(--text-1)]">{me?.name ?? "Your account"}</p>
                        {me?.email && <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">{me.email}</p>}
                      </div>
                      <div className="my-1 h-px bg-[var(--hairline)]" aria-hidden="true" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate("/app/profile");
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-xs)] border-0 bg-transparent px-2 py-2 text-left text-[14px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
                      >
                        <UserCircle size={16} strokeWidth={1.5} aria-hidden="true" />
                        Profile
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          void handleSignOut();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-xs)] border-0 bg-transparent px-2 py-2 text-left text-[14px] text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
                      >
                        <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
                        Sign out
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <nav
                aria-label="Primary"
                className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] p-1 shadow-[var(--sh-rail)] md:flex"
              >
                {TAB_NAV.map((item) => (
                  <TabLink
                    key={item.label}
                    item={item}
                    active={
                      item.to === "/app"
                        ? location.pathname === "/app"
                        : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
                    }
                    count={item.label === "Inbox" ? inboxCount ?? 0 : 0}
                  />
                ))}
              </nav>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-32 pt-6 md:px-8 md:pb-10 md:pt-8">
            <InstallPrompt />
            {pending ? (
              <div className="flex flex-col gap-4">
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : (
              <BlurFade key={location.pathname}>
                <Suspense fallback={<Skeleton className="h-40 w-full" />}>
                  <Outlet context={{ firstName }} />
                </Suspense>
              </BlurFade>
            )}
          </main>
        </div>
      </div>

      {/* Account menu click-away (sits below the sticky header so the menu stays clickable) */}
      {userMenuOpen && <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} aria-hidden="true" />}

      {/* Notifications click-away (below the sticky header so the popover stays clickable) */}
      {notificationsOpen && workspaceId && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setNotificationsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 flex items-center justify-between rounded-full bg-[var(--bg-surface)]/85 px-2 py-1.5 shadow-[var(--sh-2)] backdrop-blur md:hidden"
      >
        <MobileTab label="Home" icon={Home} active={location.pathname === "/app"} onClick={() => navigate("/app")} />
        <MobileTab label="Inbox" icon={Inbox} active={location.pathname.startsWith("/app/inbox")} onClick={() => navigate("/app/inbox")} />
        <MobileTab label="Ask" icon={Sparkles} active={askOpen} onClick={() => setAskOpen((value) => !value)} />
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
                  if (to === "/app/ask") setAskOpen(true);
                  else if (to === "/app/activity") setLedgerOpen(true);
                  else navigate(to);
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
                { label: "Bots", to: "/app/bots" },
                { label: "Templates", to: "/app/templates" },
                { label: "Insights", to: "/app/insights" },
                { label: "Ledger", to: "/app/activity" },
                { label: "Payments", to: "/app/payments" },
                { label: "Leads", to: "/app/leads" },
                { label: "Billing", to: "/app/billing" },
                { label: "Team", to: "/app/team" },
                { label: "Clients", to: "/app/clients" },
                { label: "Settings", to: "/app/settings" },
              ].map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    if (item.to === "/app/activity") setLedgerOpen(true);
                    else navigate(item.to);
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

      <AskDock open={askOpen} onOpenChange={setAskOpen} />
      <LedgerDialog open={ledgerOpen} onOpenChange={setLedgerOpen} />
    </div>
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

