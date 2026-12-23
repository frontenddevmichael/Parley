import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/cn";
import { BlurFade } from "@/components/motion/Reveal";
import { formatNaira, formatRelative } from "@/lib/format";
import {
  ArrowLeft,
  Globe,
  MessageSquare,
  Send,
  X,
} from "@/components/icons";
import { WHATSAPP_WINDOW_CLOSED_MESSAGE } from "../../../convex/lib/whatsapp";
import { INSTAGRAM_WINDOW_CLOSED_MESSAGE } from "../../../convex/lib/instagram";
import { INTENT_LABELS, LANGUAGE_LABELS, PERSONA_LABELS } from "../../../convex/lib/audience";

type Filter = "all" | "needs" | "open" | "resolved";

const FOLDERS: Array<{ value: Filter; label: string; dot: string }> = [
  { value: "all", label: "All", dot: "bg-[var(--ink)]" },
  { value: "needs", label: "Needs you", dot: "bg-[var(--warn)]" },
  { value: "open", label: "Open", dot: "bg-[var(--ok)]" },
  { value: "resolved", label: "Resolved", dot: "bg-[var(--text-3)]" },
];

const CHANNEL_LABEL: Record<string, string> = {
  widget: "Widget",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  sandbox: "Sandbox",
};

function statusChip(status: string, resolvedByBot: boolean) {
  if (status === "handoff") return <Chip tone="warn">Needs you</Chip>;
  if (status === "owner") return <Chip tone="accent">You</Chip>;
  if (status === "resolved") return <Chip>Resolved</Chip>;
  return <Chip tone="accent">{resolvedByBot ? "Parley" : "Open"}</Chip>;
}

export function Inbox() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const [filter, setFilter] = useState<Filter>("all");
  const [channel, setChannel] = useState<string>("");
  const [search, setSearch] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const list = usePaginatedQuery(
    api.conversations.list,
    workspaceId
      ? {
          workspaceId,
          filter,
          channel: (channel || undefined) as never,
          search: search.trim() || undefined,
        }
      : "skip",
    { initialNumItems: 40 },
  );
  const selected = useQuery(
    api.conversations.get,
    conversationId ? { conversationId: conversationId as never } : "skip",
  );
  const messages = useQuery(
    api.conversations.messages,
    conversationId ? { conversationId: conversationId as never } : "skip",
  );
  const markRead = useMutation(api.conversations.markRead);
  const counts = useQuery(api.conversations.folderCounts, workspaceId ? { workspaceId } : "skip");

  useEffect(() => {
    if (selected?.conversation.unreadForOwner && selected.role !== "viewer") {
      void markRead({ conversationId: selected.conversation._id as never });
    }
  }, [selected, markRead]);

  const rows = list.results as Array<{
    _id: string;
    botName: string;
    channel: string;
    visitor: { name?: string; phone?: string; email?: string; label: string };
    status: string;
    resolvedByBot: boolean;
    lastMessageAt: number;
    lastMessagePreview: string;
    unreadForOwner: number;
    persona: string | null;
    language: string | null;
    intent: string | null;
  }>;

  const inboxEmpty = rows.length === 0 && !search.trim() && !channel && filter === "all" && !conversationId;

  const activeFolder = FOLDERS.find((folder) => folder.value === filter) ?? FOLDERS[0];
  const countFor = (value: Filter) => counts?.[value];

  if (current === undefined || (workspaceId && list.status === "LoadingFirstPage")) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
        <Skeleton className="h-[520px] w-full" />
        <Skeleton className="h-[520px] w-full" />
      </div>
    );
  }

  if (inboxEmpty) {
    return (
      <BlurFade className="flex min-h-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Inbox</h1>
          <Link to="/app/unanswered" className="text-[13px] text-[var(--accent)] underline underline-offset-2">
            Unanswered questions
          </Link>
        </div>
        <section className="flex min-h-[420px] flex-col items-center justify-center rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <MessageSquare size={22} aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">No conversations yet</h2>
          <p className="mt-1 max-w-sm text-[14px] leading-6 text-[var(--text-2)]">
            When a customer messages your widget, WhatsApp or Instagram, the chat appears here.
          </p>
          <Link to="/app/bots" className="mt-5">
            <Button variant="secondary">Connect a channel</Button>
          </Link>
        </section>
      </BlurFade>
    );
  }

  return (
    <BlurFade className="flex h-[calc(100dvh-208px)] min-h-0 flex-col gap-4 lg:h-[calc(100dvh-128px)]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Inbox</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            {counts
              ? `${counts.all.count} ${counts.all.count === 1 ? "conversation" : "conversations"} across every channel${counts.all.unread > 0 ? ` · ${counts.all.unread} unread` : ""}`
              : "Customer conversations across every channel."}
          </p>
        </div>
        <div className="flex items-center gap-3 pb-0.5">
          {rows[0] && (
            <span className="hidden text-[12px] text-[var(--text-3)] sm:inline">
              Last update {formatRelative(rows[0].lastMessageAt)}
            </span>
          )}
          <Link to="/app/unanswered" className="text-[13px] text-[var(--accent)] underline underline-offset-2">
            Unanswered questions
          </Link>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        <section
          aria-label="Conversations"
          className={cn(
            "flex min-h-0 flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]",
            conversationId ? "hidden lg:flex" : "flex",
          )}
        >
          <div className="flex flex-col gap-2.5 px-3 pt-3">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{activeFolder.label}</h2>
              <span className="text-[12px] text-[var(--text-3)]">
                {(() => {
                  const bucket = countFor(filter);
                  if (!bucket) return "";
                  return `${bucket.count} ${bucket.count === 1 ? "message" : "messages"}${bucket.unread > 0 ? ` · ${bucket.unread} unread` : ""}`;
                })()}
              </span>
            </div>
            <div className="flex gap-2">
              <Input
                aria-label="Search conversations"
                placeholder="Search messages"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 flex-1 text-[13px]"
              />
              <select
                aria-label="Filter by channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="h-9 w-[112px] shrink-0 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2 text-[12px]"
              >
                <option value="">All channels</option>
                <option value="widget">Widget</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="instagram">Instagram</option>
              </select>
            </div>
            <div
              role="tablist"
              aria-label="Folders"
              className="no-scrollbar flex items-center gap-3 overflow-x-auto px-1"
            >
              {FOLDERS.map((folder) => {
                const bucket = countFor(folder.value);
                const active = filter === folder.value;
                return (
                  <button
                    key={folder.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(folder.value)}
                    className={cn(
                      "relative flex shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent pb-2.5 pt-1 text-[13px] transition-colors",
                      active
                        ? "font-medium text-[var(--text-1)]"
                        : "text-[var(--text-2)] hover:text-[var(--text-1)]",
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", folder.dot)} aria-hidden="true" />
                    {folder.label}
                    {bucket && <span className="tabular text-[11px] text-[var(--text-3)]">{bucket.count}</span>}
                    {active && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--ink)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0">
            {rows.length === 0 ? (
              <p className="p-5 text-[14px] leading-6 text-[var(--text-3)]">
                {filter !== "all" || search.trim() || channel
                  ? "No conversations in this folder."
                  : "No conversations yet. When a customer messages your widget, the chat appears here."}
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5 px-2 pb-2">
                {rows.map((row) => {
                  const unread = row.unreadForOwner > 0;
                  const active = row._id === conversationId;
                  const contact = row.visitor.email ?? row.visitor.phone;
                  return (
                    <li key={row._id} className="relative">
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-[var(--ink)]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/app/inbox/${row._id}`)}
                        aria-current={active ? "true" : undefined}
                        className={cn(
                          "flex w-full cursor-pointer items-start gap-3 rounded-[var(--r-md)] border-0 bg-transparent px-2.5 py-3 text-left transition-colors hover:bg-[var(--bg-surface-2)]",
                          active && "bg-[var(--bg-surface-2)]",
                        )}
                      >
                        <Avatar name={row.visitor.name ?? row.visitor.label} size={34} variant="beam" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-1.5">
                            {unread && (
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                                aria-label="Unread"
                              />
                            )}
                            <span
                              className={cn(
                                "truncate text-[14px] leading-5",
                                unread ? "font-semibold" : "font-medium",
                              )}
                            >
                              {row.visitor.name ?? row.visitor.label}
                            </span>
                            <span className="ml-auto shrink-0 text-[11px] leading-4 text-[var(--text-3)]">
                              {formatRelative(row.lastMessageAt)}
                            </span>
                          </span>
                          {contact && (
                            <span className="mt-0.5 block truncate text-[12px] leading-4 text-[var(--text-3)]">
                              {contact}
                            </span>
                          )}
                          <span className="mt-1 line-clamp-2 text-[13px] leading-5 text-[var(--text-2)]">
                            {row.lastMessagePreview || "No messages yet."}
                          </span>
                          <span className="mt-1.5 flex items-center gap-1.5">
                            {statusChip(row.status, row.resolvedByBot)}
                            <Chip className="shrink-0">{CHANNEL_LABEL[row.channel] ?? row.channel}</Chip>
                            <span className="truncate text-[11px] text-[var(--text-3)]">{row.botName}</span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {list.status === "CanLoadMore" && (
              <div className="p-3">
                <Button size="sm" variant="secondary" className="w-full" onClick={() => list.loadMore(40)}>
                  Load more
                </Button>
              </div>
            )}
          </div>
        </section>

        <section
          aria-label="Transcript"
          className={cn(
            "flex min-h-0 flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]",
            !conversationId && "hidden lg:flex",
          )}
        >
          {!conversationId ? (
            <div className="m-auto max-w-xs p-6 text-center text-[14px] leading-6 text-[var(--text-3)]">
              Select a conversation to read the transcript and reply.
            </div>
          ) : selected === undefined || messages === undefined ? (
            <div className="p-4">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="mt-4 h-64 w-full" />
            </div>
          ) : selected === null ? (
            <div className="m-auto max-w-xs p-6 text-center text-[14px] text-[var(--text-2)]">
              This conversation no longer exists.
            </div>
          ) : (
            <Transcript
              key={selected.conversation._id}
              conversationId={selected.conversation._id}
              botId={selected.conversation.botId}
              visitorLabel={selected.conversation.visitor.name ?? selected.conversation.visitor.label}
              contact={selected.conversation.visitor.email ?? selected.conversation.visitor.phone ?? ""}
              botName={selected.botName}
              channel={selected.conversation.channel}
              status={selected.conversation.status}
              resolvedByBot={selected.conversation.resolvedByBot}
              role={selected.role}
              whatsapp={selected.whatsapp}
              instagram={selected.instagram}
              messages={messages ?? []}
              onBack={() => navigate("/app/inbox")}
              onDetails={() => setDetailsOpen(true)}
            />
          )}
        </section>
      </div>

      {detailsOpen && conversationId && selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-stretch sm:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Conversation details"
          onClick={() => setDetailsOpen(false)}
        >
          <div
            className="max-h-[80vh] w-full overflow-y-auto rounded-t-[var(--r-xl)] bg-[var(--bg-surface)] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:h-full sm:max-h-none sm:max-w-[360px] sm:rounded-none sm:rounded-l-[var(--r-xl)] sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">Details</h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close details"
                className="cursor-pointer border-0 bg-transparent p-2 text-[var(--text-2)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <ContextPanel
              conversationId={selected.conversation._id}
              botId={selected.conversation.botId}
              visitor={selected.conversation.visitor}
              persona={selected.conversation.persona}
              language={selected.conversation.language}
              intent={selected.conversation.intent}
              role={selected.role}
              messages={messages ?? []}
            />
          </div>
        </div>
      )}
    </BlurFade>
  );
}

function parseNairaToKobo(value: string): number | null {
  const cleaned = value.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

type MessageRow = {
  _id: string;
  role: string;
  content: string;
  streaming: boolean;
  createdAt: number;
  meta: { decision?: string; topScore?: number; latencyMs?: number } | null;
  facts: Array<{ _id: string; statement: string }>;
  audioUrl?: string | null;
};

function Transcript({
  conversationId,
  botId,
  visitorLabel,
  contact,
  botName,
  channel,
  status,
  resolvedByBot,
  role,
  whatsapp,
  instagram,
  messages,
  onBack,
  onDetails,
}: {
  conversationId: string;
  botId: string;
  visitorLabel: string;
  contact?: string;
  botName: string;
  channel: string;
  status: string;
  resolvedByBot: boolean;
  role: string;
  whatsapp: { connected: boolean; windowClosesAt: number | null } | null;
  instagram: { connected: boolean; windowClosesAt: number | null } | null;
  messages: MessageRow[];
  onBack: () => void;
  onDetails: () => void;
}) {
  const takeOver = useMutation(api.conversations.takeOver);
  const handBack = useMutation(api.conversations.handBack);
  const resolve = useMutation(api.conversations.resolve);
  const ownerReply = useMutation(api.conversations.ownerReply);
  const sendTemplate = useAction(api.channels.whatsapp.sendTemplate);
  const sendVoiceNote = useAction(api.channels.whatsapp.sendVoiceNote);
  const createVoiceUpload = useMutation(api.channels.whatsapp.createVoiceUpload);
  const voiceInputRef = useRef<HTMLInputElement>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateLanguage, setTemplateLanguage] = useState("en_US");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const canEdit = role !== "viewer";
  const isEscalated = messages.some((m) => m.role === "bot" && m.meta?.decision === "escalated");
  const channelConnected =
    channel === "whatsapp"
      ? Boolean(whatsapp?.connected)
      : channel === "instagram"
        ? Boolean(instagram?.connected)
        : true;
  const windowState = channel === "whatsapp" ? whatsapp : channel === "instagram" ? instagram : null;
  const windowClosed =
    (channel === "whatsapp" || channel === "instagram") &&
    (!windowState?.windowClosesAt || Date.now() > windowState.windowClosesAt);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const sendVoiceFile = async (file: File) => {
    setError(null);
    if (file.size === 0) {
      setError("That file is empty. Choose another recording.");
      return;
    }
    setVoiceBusy(true);
    try {
      const { uploadUrl } = await createVoiceUpload({ conversationId: conversationId as never });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "content-type": file.type || "audio/ogg" },
        body: file,
      });
      if (!response.ok) throw new Error("Could not upload the voice note. Try again.");
      const uploaded = (await response.json()) as { storageId?: string };
      if (!uploaded.storageId) throw new Error("Could not upload the voice note. Try again.");
      await sendVoiceNote({ conversationId: conversationId as never, storageId: uploaded.storageId as never });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the voice note.");
    } finally {
      setVoiceBusy(false);
      if (voiceInputRef.current) voiceInputRef.current.value = "";
    }
  };

  const send = async () => {
    if (!reply.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      await ownerReply({ conversationId: conversationId as never, content: reply, remember: remember && isEscalated });
      setReply("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your reply.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2 p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversations"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] text-[var(--text-2)] lg:hidden"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <Avatar name={visitorLabel} size={32} variant="beam" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{visitorLabel}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--text-3)]">
              {channel === "widget" ? <Globe size={12} aria-hidden="true" /> : <MessageSquare size={12} aria-hidden="true" />}
              <span>{CHANNEL_LABEL[channel] ?? channel}</span>
              {contact && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{contact}</span>
                </>
              )}
              {statusChip(status, resolvedByBot)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <Button size="sm" variant="ghost" onClick={onDetails}>
            Details
          </Button>
          {canEdit && (status === "open" || status === "handoff") && (
            <Button size="sm" variant="secondary" className="bg-[var(--bg-surface-2)]" disabled={busy} onClick={() => void act(() => takeOver({ conversationId: conversationId as never }))}>
              Take over
            </Button>
          )}
          {canEdit && status === "owner" && (
            <Button size="sm" variant="secondary" className="bg-[var(--bg-surface-2)]" disabled={busy} onClick={() => void act(() => handBack({ conversationId: conversationId as never }))}>
              Hand back to Parley
            </Button>
          )}
          {canEdit && status !== "resolved" && (
            <Button size="sm" variant="secondary" className="bg-[var(--bg-surface-2)]" disabled={busy} onClick={() => void act(() => resolve({ conversationId: conversationId as never }))}>
              Resolve
            </Button>
          )}
          {!canEdit && <span className="text-[12px] text-[var(--text-3)]">Ask an admin to reply.</span>}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5" aria-live="polite">
        {messages.length === 0 && (
          <p className="m-auto text-center text-[13px] text-[var(--text-3)]">No messages in this conversation yet.</p>
        )}
        {messages.map((message) => {
          if (message.role === "system") {
            return (
              <p key={message._id} className="mx-auto rounded-full bg-[var(--bg-surface-2)] px-3 py-1 text-center text-[12px] text-[var(--text-3)]">
                {message.content}
              </p>
            );
          }
          const sender =
            message.role === "customer" ? visitorLabel : message.role === "bot" ? "Parley" : "You";
          const recipient = message.role === "customer" ? botName : visitorLabel;
          return (
            <article key={message._id} className="flex flex-col gap-2">
              <header className="flex items-start gap-3">
                <Avatar name={sender} size={32} variant="beam" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold leading-5">{sender}</p>
                  <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">to {recipient}</p>
                </div>
                <span className="shrink-0 text-[11px] leading-4 text-[var(--text-3)]">
                  {formatRelative(message.createdAt)}
                </span>
              </header>
              {message.role === "bot" && message.meta?.decision === "escalated" && (
                <p className="text-[11px] text-[var(--text-3)]">Parley couldn&apos;t answer this and asked you.</p>
              )}
              <div className="whitespace-pre-wrap text-[14px] leading-6 text-[var(--text-1)]">
                {message.audioUrl && (
                  <audio
                    controls
                    src={message.audioUrl}
                    aria-label="Voice note"
                    className="mb-2 block w-[220px] max-w-full"
                  />
                )}
                {message.content}
                {message.streaming && (
                  <span
                    className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-[var(--accent)] align-middle"
                    aria-hidden="true"
                  />
                )}
              </div>
              {message.role !== "customer" && message.facts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {message.facts.map((fact) => (
                    <Link key={fact._id} to={`/app/bots/${botId}/knowledge/f/${fact._id}`}>
                      <Chip tone="accent">Source</Chip>
                    </Link>
                  ))}
                </div>
              )}
            </article>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="p-3">
        {error && (
          <p role="alert" className="mb-2 text-[13px] font-medium text-[var(--danger)]">
            {error}
          </p>
        )}
        {status === "resolved" ? (
          <p className="text-[13px] text-[var(--text-3)]">This conversation is resolved. New customer messages reopen it.</p>
        ) : !canEdit ? (
          <p className="text-[13px] text-[var(--text-3)]">Viewers can read only.</p>
        ) : status === "owner" && !channelConnected ? (
          <p className="text-[13px] text-[var(--text-3)]">
            {channel === "instagram" ? "Instagram" : "WhatsApp"} is not connected.{" "}
            <Link to={`/app/bots/${botId}/channels`} className="text-[var(--accent)] underline underline-offset-2">
              Open Channels
            </Link>{" "}
            to reconnect it before replying.
          </p>
        ) : status === "owner" && windowClosed && channel === "instagram" ? (
          <p role="status" className="text-[13px] leading-5 text-[var(--text-2)]">
            {INSTAGRAM_WINDOW_CLOSED_MESSAGE}
          </p>
        ) : status === "owner" && windowClosed ? (
          <div className="flex flex-col gap-2.5">
            <p role="status" className="text-[13px] leading-5 text-[var(--text-2)]">
              {WHATSAPP_WINDOW_CLOSED_MESSAGE}
            </p>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!templateName.trim() || busy) return;
                void act(async () => {
                  await sendTemplate({
                    conversationId: conversationId as never,
                    templateName: templateName.trim(),
                    languageCode: templateLanguage.trim(),
                  });
                  setTemplateName("");
                });
              }}
            >
              <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[12px] text-[var(--text-2)]">
                Approved template name
                <Input
                  aria-label="Approved template name"
                  placeholder="e.g. order_update"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  className="h-9 text-[13px]"
                />
              </label>
              <label className="flex w-[100px] flex-col gap-1 text-[12px] text-[var(--text-2)]">
                Language
                <Input
                  aria-label="Template language code"
                  value={templateLanguage}
                  onChange={(e) => setTemplateLanguage(e.target.value)}
                  className="h-9 text-[13px]"
                />
              </label>
              <Button type="submit" size="sm" variant="secondary" disabled={busy || !templateName.trim()}>
                Send template
              </Button>
            </form>
          </div>
        ) : status === "owner" ? (
          <div className="flex flex-col gap-2">
            {isEscalated && (
              <label className="flex items-center gap-2 text-[13px] text-[var(--text-2)]">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember this answer
              </label>
            )}
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label htmlFor="owner-reply" className="sr-only">
                Reply to customer
              </label>
              <textarea
                id="owner-reply"
                rows={2}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Type your reply"
                disabled={busy}
                className="min-h-[44px] flex-1 resize-none rounded-[var(--r-md)] border-0 bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[14px] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
              />
              <Button type="submit" aria-label="Send reply" disabled={busy || !reply.trim()}>
                <Send size={16} aria-hidden="true" />
              </Button>
            </form>
            {channel === "whatsapp" && (
              <div className="flex items-center gap-2">
                <input
                  ref={voiceInputRef}
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  aria-label="Choose a voice note to send"
                  disabled={busy || voiceBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void sendVoiceFile(file);
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || voiceBusy}
                  onClick={() => voiceInputRef.current?.click()}
                >
                  {voiceBusy ? "Sending voice note…" : "Voice note"}
                </Button>
                <span className="text-[12px] text-[var(--text-3)]">Audio file up to 5 MB.</span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Reply (take over to type)"
              placeholder="Parley is replying. Take over to reply yourself."
              disabled
              className="h-11 flex-1 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[13px] text-[var(--text-3)]"
            />
            {canEdit && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act(() => takeOver({ conversationId: conversationId as never }))}>
                Take over
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function ContextPanel({
  conversationId,
  botId,
  visitor,
  persona,
  language,
  intent,
  role,
  messages,
}: {
  conversationId: string;
  botId: string;
  visitor: { name?: string; phone?: string; email?: string; label: string };
  persona: string | null;
  language: string | null;
  intent: string | null;
  role: string;
  messages: MessageRow[];
}) {
  const updateContact = useMutation(api.conversations.updateContact);
  const paymentLinks = useQuery(api.payments.listByConversation, { conversationId: conversationId as never });
  const products = useQuery(api.products.list, { botId: botId as never });
  const createLink = useAction(api.payments.createLink);
  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [linkProductId, setLinkProductId] = useState("");
  const [linkAmount, setLinkAmount] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [name, setName] = useState(visitor.name ?? "");
  const [phone, setPhone] = useState(visitor.phone ?? "");
  const [email, setEmail] = useState(visitor.email ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canEdit = role !== "viewer";
  const lastBotWithFacts = [...messages].reverse().find((m) => m.role === "bot" && m.facts.length > 0);
  const hasContact = Boolean(visitor.name || visitor.phone || visitor.email);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateContact({
        conversationId: conversationId as never,
        name,
        phone,
        email,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save contact details.");
    } finally {
      setSaving(false);
    }
  };

  const submitLink = async () => {
    if (linkBusy) return;
    setLinkError(null);
    let amountKobo: number | null = null;
    if (!linkProductId) {
      amountKobo = parseNairaToKobo(linkAmount);
      if (amountKobo === null) {
        setLinkError("Enter an amount like 2500 or 2500.50.");
        return;
      }
    }
    setLinkBusy(true);
    try {
      await createLink({
        conversationId: conversationId as never,
        ...(linkProductId ? { productId: linkProductId as never } : { amountKobo: amountKobo! }),
      });
      setLinkFormOpen(false);
      setLinkProductId("");
      setLinkAmount("");
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Could not create the payment link.");
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[15px] font-semibold">Visitor</h2>
        <div className="mt-2 flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)]">
            Name
            <Input aria-label="Visitor name" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} className="h-9 text-[13px]" />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)]">
            Phone
            <Input aria-label="Visitor phone" value={phone} disabled={!canEdit} onChange={(e) => setPhone(e.target.value)} className="h-9 text-[13px]" />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)]">
            Email
            <Input aria-label="Visitor email" value={email} disabled={!canEdit} onChange={(e) => setEmail(e.target.value)} className="h-9 text-[13px]" />
          </label>
          {canEdit && (
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : saved ? "Saved" : "Save contact"}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-[15px] font-semibold">Sense</h2>
        <dl className="mt-2 flex flex-col gap-1.5 text-[13px]">
          <div className="flex justify-between gap-2">
            <dt className="text-[var(--text-2)]">Persona</dt>
            <dd className="font-medium">{persona && persona !== "unknown" ? (PERSONA_LABELS[persona] ?? persona) : "Not known yet"}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[var(--text-2)]">Language</dt>
            <dd className="font-medium">{language ? (LANGUAGE_LABELS[language] ?? language) : "Not known yet"}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[var(--text-2)]">Intent</dt>
            <dd className="font-medium">{intent ? (INTENT_LABELS[intent] ?? intent) : "Not known yet"}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[var(--text-2)]">Lead</dt>
            <dd className="font-medium">{hasContact ? "Captured" : "Not captured"}</dd>
          </div>
        </dl>
      </div>

      <div>
        <h2 className="text-[15px] font-semibold">Facts in last answer</h2>
        {lastBotWithFacts ? (
          <div className="mt-2 flex flex-col gap-2">
            {lastBotWithFacts.facts.map((fact) => (
              <Link
                key={fact._id}
                to={`/app/bots/${botId}/knowledge/f/${fact._id}`}
                className="rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2.5 py-2 text-[13px] leading-5 hover:underline"
              >
                {fact.statement}
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-[13px] text-[var(--text-3)]">No bot answer with sources yet.</p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Payment links</h2>
          {canEdit && !linkFormOpen && (
            <button
              type="button"
              onClick={() => {
                setLinkError(null);
                setLinkFormOpen(true);
              }}
              className="cursor-pointer border-0 bg-transparent text-[12px] text-[var(--accent)] underline underline-offset-2"
            >
              Create payment link
            </button>
          )}
        </div>
        {linkFormOpen && canEdit && (
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submitLink();
            }}
          >
            <select
              aria-label="Product for payment link"
              value={linkProductId}
              onChange={(e) => setLinkProductId(e.target.value)}
              className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2 text-[13px]"
            >
              <option value="">Custom amount</option>
              {(products?.products ?? []).map((product) => (
                <option key={product._id} value={product._id}>
                  {product.name} · {formatNaira(product.priceKobo)}
                </option>
              ))}
            </select>
            {!linkProductId && (
              <Input
                aria-label="Payment amount in Naira"
                value={linkAmount}
                onChange={(e) => setLinkAmount(e.target.value)}
                placeholder="Amount in Naira, e.g. 2500"
                inputMode="decimal"
                className="h-9 text-[13px]"
              />
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={linkBusy}>
                {linkBusy ? "Creating…" : "Create link"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setLinkFormOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {linkError && (
          <p role="alert" className="mt-2 text-[12px] font-medium text-[var(--danger)]">
            {linkError}{" "}
            {/Paystack is not connected/i.test(linkError) && (
              <Link to="/app/payments" className="text-[var(--accent)] underline underline-offset-2">
                Open Payments
              </Link>
            )}
          </p>
        )}
        {paymentLinks === undefined ? (
          <Skeleton className="mt-2 h-10 w-full" />
        ) : paymentLinks.links.length === 0 ? (
          <p className="mt-1 text-[13px] text-[var(--text-3)]">No payment links yet.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {paymentLinks.links.map((link) => (
              <li
                key={link._id}
                className="flex items-center justify-between gap-2 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2.5 py-2 text-[13px]"
              >
                <span className="min-w-0">
                  <span className="tabular block font-medium">{formatNaira(link.amountKobo)}</span>
                  <span className="block truncate text-[12px] text-[var(--text-3)]">
                    {link.productName ?? "Custom amount"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <Chip tone={link.status === "paid" ? "success" : link.status === "failed" ? "danger" : "warn"}>
                    {link.status === "paid" ? "Paid" : link.status === "failed" ? "Failed" : link.status === "expired" ? "Expired" : "Pending"}
                  </Chip>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[12px] text-[var(--accent)] underline underline-offset-2"
                  >
                    Open
                  </a>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
