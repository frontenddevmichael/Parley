import { useEffect, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { api } from "../../../convex/_generated/api";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { Donut, type Segment } from "@/components/charts/ChartKit";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  BookOpen,
  Bot,
  Browser,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CurrencyNgn,
  Flask,
  Folder,
  Gauge,
  Home,
  LayoutGrid,
  ListChecks,
  Microphone,
  Plus,
  Plugs,
  SealCheck,
  Smiley,
  Trash2,
  Users,
  Wallet,
} from "@/components/icons";
import { EASE, SidebarItem, SidebarLabel, SidebarStagger } from "./motion";
import { SidebarRow, SidebarSectionLabel } from "./SidebarRow";

const EXPANDED_WIDTH = 264;
const COLLAPSED_WIDTH = 72;

type NavItem = { label: string; to: string; icon: typeof Home };

const ANALYZE: NavItem[] = [
  { label: "Payments", to: "/app/payments", icon: CurrencyNgn },
  { label: "Leads", to: "/app/leads", icon: Users },
];

const ACCOUNT: NavItem[] = [
  { label: "Billing", to: "/app/billing", icon: Wallet },
  { label: "Team", to: "/app/team", icon: Users },
  { label: "Clients", to: "/app/clients", icon: Folder },
  { label: "Settings", to: "/app/settings", icon: Gauge },
];

const BOT_SECTIONS: Array<{ label: string; segment: string; icon: typeof Home }> = [
  { label: "Knowledge", segment: "knowledge", icon: BookOpen },
  { label: "Interview", segment: "interview", icon: Microphone },
  { label: "Sandbox", segment: "sandbox", icon: Flask },
  { label: "Review", segment: "review", icon: SealCheck },
  { label: "Personality", segment: "personality", icon: Smiley },
  { label: "Rules", segment: "rules", icon: ListChecks },
  { label: "Catalog", segment: "catalog", icon: LayoutGrid },
  { label: "Widget", segment: "widget", icon: Browser },
  { label: "Channels", segment: "channels", icon: Plugs },
];

function isActive(pathname: string, to: string): boolean {
  if (to === "/app") return pathname === "/app";
  return pathname === to || pathname.startsWith(`${to}/`);
}

function Divider() {
  return <div className="mx-1 my-1.5 h-px bg-[var(--line)]" aria-hidden="true" />;
}

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const location = useLocation();
  const path = location.pathname;
  const reduce = useReducedMotion();
  const { isAuthenticated } = useConvexAuth();
  const current = useQuery(api.workspaces.current, isAuthenticated ? {} : "skip");
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const workspaceId = current?.workspace._id;
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const usage = useQuery(api.usage.forWorkspace, workspaceId ? { workspaceId } : "skip");
  const activeBotId = path.match(/\/app\/bots\/([^/]+)/)?.[1] ?? null;
  const activeBot = useQuery(
    api.bots.get,
    isAuthenticated && activeBotId ? { botId: activeBotId as never } : "skip",
  );

  const navigate = useNavigate();
  const removeBot = useMutation(api.bots.remove);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const canDelete = current?.role === "owner" || current?.role === "admin";

  useEffect(() => {
    if (!pendingDelete) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) setPendingDelete(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingDelete, deleting]);

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await removeBot({ botId: pendingDelete.id as never });
      if (activeBotId === pendingDelete.id) navigate("/app");
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the bot.");
    } finally {
      setDeleting(false);
    }
  };

  const conversationLimit = usage?.limits?.conversations ?? 0;
  const usageLabel = usage
    ? `Usage: ${usage.conversations} of ${conversationLimit > 0 ? conversationLimit : "unlimited"} conversations`
    : "Usage";
  const usageSegments: Segment[] | null = usage
    ? [
        { name: "Used", value: usage.conversations, fill: "var(--ink)" },
        { name: "Remaining", value: Math.max(0, conversationLimit - usage.conversations), fill: "hatch" },
      ]
    : null;

  return (
    <>
    <motion.aside
      aria-label="Sidebar"
      initial={false}
      animate={{ width: collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH }}
      transition={reduce ? { duration: 0 } : { duration: 0.24, ease: EASE }}
      className="sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-[var(--bg-sidebar)] md:block"
    >
      <div style={{ width: EXPANDED_WIDTH }} className="flex h-full flex-col">
        <SidebarStagger className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-2 pt-3">
          {/* Workspace + collapse toggle */}
          <SidebarItem className="flex items-center">
            <Link
              to="/app"
              aria-label="Parley home"
              title={collapsed ? "Parley home" : undefined}
              className="flex min-w-0 flex-1 items-center rounded-[var(--r-sm)] no-underline"
            >
              <span className="flex h-10 w-[52px] shrink-0 items-center justify-center text-[var(--text-1)]">
                <Logo size={20} />
              </span>
              <SidebarLabel collapsed={collapsed} order={0} className="flex min-w-0 flex-1 flex-col whitespace-nowrap">
                <span className="truncate text-[14px] font-medium leading-5 text-[var(--text-1)]">
                  {current?.workspace.name ?? "Parley"}
                </span>
                <span className="truncate text-[11px] leading-4 text-[var(--text-3)]">Workspace</span>
              </SidebarLabel>
            </Link>
            {!collapsed && (
              <button
                type="button"
                onClick={onToggle}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-transparent text-[var(--text-3)] transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
              >
                <ChevronsLeft size={18} aria-hidden="true" />
              </button>
            )}
          </SidebarItem>

          {collapsed && (
            <SidebarItem>
              <SidebarRow icon={ChevronsRight} label="Expand sidebar" onClick={onToggle} collapsed order={1} />
            </SidebarItem>
          )}

          <SidebarItem>
            <Divider />
          </SidebarItem>

          {/* Bots tree */}
          <SidebarItem>
            <SidebarSectionLabel collapsed={collapsed} order={4}>
              Bots
            </SidebarSectionLabel>
          </SidebarItem>
          {bots === undefined ? (
            <SidebarItem>
              <div className="flex h-9 items-center" aria-hidden="true">
                <span className="flex h-full w-[52px] shrink-0 items-center justify-center">
                  <Skeleton className="h-[18px] w-[18px] rounded-[var(--r-sm)]" />
                </span>
                <SidebarLabel collapsed={collapsed} order={5} className="flex min-w-0 flex-1 items-center">
                  <Skeleton className="h-3 w-24" />
                </SidebarLabel>
              </div>
            </SidebarItem>
          ) : bots.length === 0 ? (
            <SidebarItem>
              <SidebarLabel
                collapsed={collapsed}
                order={5}
                className="block whitespace-nowrap px-3 py-1 text-[12px] leading-5 text-[var(--text-3)]"
              >
                No bots yet.{" "}
                <Link to="/onboarding" className="text-[var(--text-1)] underline underline-offset-2">
                  Set up a bot
                </Link>
              </SidebarLabel>
            </SidebarItem>
          ) : (
            bots.map((bot, index) => {
              const base = `/app/bots/${bot._id}`;
              const isActiveBot = bot._id === activeBotId;
              return (
                <div key={bot._id} className="flex flex-col gap-0.5">
                  <SidebarItem>
                    <div className="group relative">
                      <SidebarRow
                        icon={Bot}
                        label={bot.name}
                        to={`${base}/knowledge`}
                        active={isActiveBot}
                        collapsed={collapsed}
                        order={5 + index}
                        reserveRight={!collapsed && canDelete}
                      />
                      {!collapsed && canDelete && (
                        <button
                          type="button"
                          aria-label={`Delete ${bot.name}`}
                          title={`Delete ${bot.name}`}
                          onClick={() => {
                            setDeleteError(null);
                            setPendingDelete({ id: bot._id, name: bot.name });
                          }}
                          className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-transparent text-[var(--text-3)] transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--danger)]"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </SidebarItem>
                  {isActiveBot && !collapsed && (
                    <div className="ml-[26px] flex flex-col gap-0.5 border-l border-[var(--line)] pl-1.5">
                      {BOT_SECTIONS.map((section, sectionIndex) => {
                        const isActiveSection =
                          section.segment === "knowledge"
                            ? path.startsWith(`${base}/knowledge`)
                            : path === `${base}/${section.segment}`;
                        const reviewCount =
                          section.segment === "review" ? activeBot?.counts.reviewQueue ?? 0 : 0;
                        return (
                          <SidebarItem key={section.label}>
                            <SidebarRow
                              icon={section.icon}
                              label={section.label}
                              to={`${base}/${section.segment}`}
                              active={isActiveSection}
                              collapsed={false}
                              order={6 + sectionIndex}
                              small
                              indent
                              count={reviewCount}
                              attention
                            />
                          </SidebarItem>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <SidebarItem>
            <SidebarRow icon={Plus} label="New bot" to="/onboarding" collapsed={collapsed} order={7} />
          </SidebarItem>
          <SidebarItem>
            <SidebarRow icon={LayoutGrid} label="Templates" to="/app/templates" collapsed={collapsed} order={8} small />
          </SidebarItem>

          <SidebarItem>
            <Divider />
          </SidebarItem>

          <SidebarItem>
            <SidebarSectionLabel collapsed={collapsed} order={0}>
              Analyze
            </SidebarSectionLabel>
          </SidebarItem>
          {ANALYZE.map((item, index) => (
            <SidebarItem key={item.to}>
              <SidebarRow
                icon={item.icon}
                label={item.label}
                to={item.to}
                active={isActive(path, item.to)}
                collapsed={collapsed}
                order={1 + index}
              />
            </SidebarItem>
          ))}

          <SidebarItem>
            <Divider />
          </SidebarItem>

          <SidebarItem>
            <SidebarSectionLabel collapsed={collapsed} order={0}>
              Account
            </SidebarSectionLabel>
          </SidebarItem>
          {ACCOUNT.map((item, index) => (
            <SidebarItem key={item.to}>
              <SidebarRow
                icon={item.icon}
                label={item.label}
                to={item.to}
                active={isActive(path, item.to)}
                collapsed={collapsed}
                order={1 + index}
              />
            </SidebarItem>
          ))}

          <div className="flex-1" />
        </SidebarStagger>

        {/* Footer: usage + profile */}
        <SidebarStagger className="flex flex-col gap-1 px-2.5 pb-3 pt-2">
          {usage && usageSegments && (
            <SidebarItem>
              {collapsed ? (
                <Link
                  to="/app/billing"
                  title={usageLabel}
                  aria-label={`${usageLabel}. Open billing.`}
                  className="mx-auto flex h-10 w-[52px] items-center justify-center rounded-[var(--r-sm)] no-underline hover:bg-[var(--bg-surface-2)]"
                >
                  {conversationLimit > 0 ? (
                    <Donut size={30} segments={usageSegments}>
                      <span className="tabular text-[9px] font-medium leading-none">{usage.conversations}</span>
                    </Donut>
                  ) : (
                    <span className="tabular text-[13px]">{usage.conversations}</span>
                  )}
                </Link>
              ) : (
                <div className="rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3 shadow-[var(--sh-tab)]">
                  <div className="flex items-center gap-2.5">
                    {conversationLimit > 0 ? (
                      <Donut size={36} segments={usageSegments}>
                        <span className="tabular text-[10px] font-medium leading-3">{usage.conversations}</span>
                      </Donut>
                    ) : (
                      <span className="tabular text-[16px] font-light">{usage.conversations}</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] leading-4 text-[var(--text-3)]">Current plan</p>
                      <p className="truncate text-[13px] font-medium leading-5">{usage.planName}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] leading-4 text-[var(--text-2)]">
                    {usage.conversations.toLocaleString("en-NG")} of{" "}
                    {conversationLimit > 0
                      ? conversationLimit.toLocaleString("en-NG")
                      : "unlimited"}{" "}
                    conversations this month
                  </p>
                  <Link to="/app/billing" className="mt-2 block">
                    <Button size="sm" variant="secondary" className="w-full bg-[var(--bg-surface-2)]">
                      View plans
                    </Button>
                  </Link>
                </div>
              )}
            </SidebarItem>
          )}

          <SidebarItem>
            <Link
              to="/app/profile"
              aria-label={me?.name ? `Profile: ${me.name}` : "Profile"}
              title={collapsed ? "Profile" : undefined}
              className="flex h-11 items-center rounded-[var(--r-sm)] no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
            >
              <span className="flex h-full w-[52px] shrink-0 items-center justify-center">
                <Avatar name={me?.name ?? "Parley"} size={28} variant="beam" />
              </span>
              <SidebarLabel
                collapsed={collapsed}
                order={8}
                className="flex min-w-0 flex-1 flex-col whitespace-nowrap pr-2"
              >
                <span className="truncate text-[13px] font-medium leading-5 text-[var(--text-1)]">
                  {me?.name ?? "Your account"}
                </span>
                {me?.email && (
                  <span className="truncate text-[11px] leading-4 text-[var(--text-3)]">{me.email}</span>
                )}
              </SidebarLabel>
              {!collapsed && (
                <ChevronRight size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
              )}
            </Link>
          </SidebarItem>
        </SidebarStagger>
      </div>
    </motion.aside>
    {pendingDelete && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm"
        onClick={() => {
          if (!deleting) setPendingDelete(null);
        }}
      >
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-bot-title"
          aria-describedby="delete-bot-copy"
          className="w-full max-w-sm rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-dock)]"
          onClick={(event) => event.stopPropagation()}
        >
          <h2 id="delete-bot-title" className="text-[17px] font-medium leading-6">
            Delete {pendingDelete.name}?
          </h2>
          <p id="delete-bot-copy" className="mt-2 text-[13px] leading-5 text-[var(--text-2)]">
            This removes the bot and its sources, facts, chats, widget and channels. You cannot undo
            this.
          </p>
          {deleteError && (
            <p role="alert" className="mt-3 text-[13px] font-medium text-[var(--danger)]">
              {deleteError}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              disabled={deleting}
              onClick={() => setPendingDelete(null)}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-4 text-[14px] font-medium text-[var(--text-1)] transition-colors hover:bg-[var(--bg-sunken)] disabled:opacity-45"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDelete()}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-[var(--r-md)] border-0 bg-[var(--danger)] px-4 text-[14px] font-medium text-[var(--ink-text)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {deleting ? "Deleting…" : "Delete bot"}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
