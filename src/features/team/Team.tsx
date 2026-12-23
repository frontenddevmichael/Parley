import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { ChevronsUpDown, Plus, Users, X } from "@/components/icons";

type Role = "owner" | "admin" | "editor" | "viewer";

const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

const ROLE_HINT: Record<Role, string> = {
  owner: "Owns this workspace.",
  admin: "Can manage members, billing and settings.",
  editor: "Can build and edit bots and knowledge.",
  viewer: "Can view everything, change nothing.",
};

function formatDate(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function Team() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const team = useQuery(api.team.members, workspaceId ? { workspaceId } : "skip");
  const inviteMember = useMutation(api.team.invite);
  const updateRole = useMutation(api.team.setRole);
  const removeMember = useMutation(api.team.removeMember);
  const revokeInvite = useMutation(api.team.revokeInvite);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteResult, setInviteResult] = useState<{
    email: string;
    link: string;
    emailConfigured: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (current === undefined || team === undefined) {
    return <Skeleton className="h-[420px] w-full" />;
  }
  if (!workspaceId) {
    return (
      <p className="text-[14px] text-[var(--text-3)]">
        Sign out and sign in again to create your workspace.
      </p>
    );
  }

  const isOwner = team.role === "owner";
  const canManage = isOwner || team.role === "admin";

  const submitInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (inviting) return;
    setInviteError(null);
    setInviteResult(null);
    setInviting(true);
    try {
      const result = await inviteMember({ workspaceId, email, role });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setInviteResult({
        email: result.email,
        link: `${origin}/invite/${result.token}`,
        emailConfigured: result.emailConfigured,
      });
      setEmail("");
      setRole("editor");
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Could not send the invite.");
    } finally {
      setInviting(false);
    }
  };

  const copyLink = async () => {
    if (!inviteResult) return;
    try {
      await navigator.clipboard.writeText(inviteResult.link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setInviteError("Could not copy the link. Select and copy it manually.");
    }
  };

  const changeRole = async (memberId: string, nextRole: Role) => {
    setActionError(null);
    setBusyId(memberId);
    try {
      await updateRole({ workspaceId, memberId: memberId as never, role: nextRole });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not change the role.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (memberId: string) => {
    setActionError(null);
    setBusyId(memberId);
    try {
      await removeMember({ workspaceId, memberId: memberId as never });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not remove the member.");
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (inviteId: string) => {
    setActionError(null);
    setBusyId(inviteId);
    try {
      await revokeInvite({ inviteId: inviteId as never });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not revoke the invite.");
    } finally {
      setBusyId(null);
    }
  };

  const roleOptions = (memberRole: Role): Role[] => {
    if (memberRole === "owner") return ["owner"];
    if (isOwner) return ["admin", "editor", "viewer"];
    return ["editor", "viewer"];
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Team</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Who can work on this workspace, and what each person can change.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="tabular flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[12px] text-[var(--text-2)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            {team.seats.used} of {team.seats.limit} seats
            {team.seats.pending > 0 && ` · ${team.seats.pending} pending`}
          </p>
          {canManage && (
            <Button
              size="sm"
              aria-expanded={inviteOpen}
              aria-controls="invite-form"
              onClick={() => setInviteOpen((open) => !open)}
            >
              <Plus size={15} aria-hidden="true" />
              Invite member
            </Button>
          )}
        </div>
      </div>

      {canManage && inviteOpen && (
        <section
          id="invite-form"
          className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold">Invite someone</h2>
              <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">
                They get an email with a link to join this workspace. Invites expire after 7 days.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              aria-label="Close invite form"
              className="cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-1.5 text-[var(--text-3)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={(e) => void submitInvite(e)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-[13px] font-medium">
              Email
              <Input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@business.com"
                aria-label="Email address"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium sm:w-40">
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                aria-label="Invite role"
                className="h-10 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[14px] text-[var(--text-1)] focus:outline-none"
              >
                {(isOwner ? (["admin", "editor", "viewer"] as Role[]) : (["editor", "viewer"] as Role[])).map(
                  (option) => (
                    <option key={option} value={option}>
                      {ROLE_LABEL[option]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <Button type="submit" disabled={inviting} className="sm:w-auto">
              {inviting ? "Sending…" : "Send invite"}
            </Button>
          </form>
          {inviteError && (
            <p
              role="alert"
              className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
            >
              {inviteError}
            </p>
          )}
          {inviteResult && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2.5 text-[13px] leading-5"
            >
              <p>
                {inviteResult.emailConfigured
                  ? `Invite email sent to ${inviteResult.email}.`
                  : `Email is not configured. Copy the invite link and send it to ${inviteResult.email}.`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-[var(--r-xs)] bg-[var(--bg-surface)] px-2 py-1 text-[12px] text-[var(--text-2)]">
                  {inviteResult.link}
                </code>
                <Button type="button" variant="secondary" onClick={() => void copyLink()}>
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {!canManage && (
        <p className="text-[13px] text-[var(--text-3)]">
          Only owners and admins can invite people, change roles or remove members.
        </p>
      )}

      {actionError && (
        <p
          role="alert"
          className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
        >
          {actionError}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Members</h2>
          <span className="tabular text-[12px] text-[var(--text-3)]">{team.members.length}</span>
        </div>
        {team.members.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface)] px-5 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
              <Users size={20} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-medium">No members yet</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {team.members.map((member) => {
              const editable =
                canManage && member.role !== "owner" && !member.isSelf && busyId !== member._id;
              const canRemove =
                canManage &&
                member.role !== "owner" &&
                !member.isSelf &&
                (isOwner || member.role !== "admin") &&
                busyId !== member._id;
              return (
                <article
                  key={member._id}
                  className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={member.name ?? member.email ?? member._id} size={36} variant="beam" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium leading-5">
                        {member.name ?? member.email ?? "Member"}
                        {member.isSelf && (
                          <span className="ml-2 text-[12px] font-normal text-[var(--text-3)]">You</span>
                        )}
                      </p>
                      {member.email && (
                        <p className="truncate text-[12px] leading-4 text-[var(--text-3)]">{member.email}</p>
                      )}
                    </div>
                    {editable ? (
                      <span className="relative inline-flex shrink-0 items-center">
                        <select
                          value={member.role}
                          aria-label={`Role for ${member.name ?? member.email ?? "member"}`}
                          onChange={(e) => void changeRole(member._id, e.target.value as Role)}
                          className="h-6 cursor-pointer appearance-none rounded-full border-0 bg-[var(--bg-surface-2)] pl-2.5 pr-6 text-[12px] font-medium text-[var(--text-2)] focus:outline-none"
                        >
                          {roleOptions(member.role).map((option) => (
                            <option key={option} value={option}>
                              {ROLE_LABEL[option]}
                            </option>
                          ))}
                        </select>
                        <ChevronsUpDown
                          size={11}
                          className="pointer-events-none absolute right-2 text-[var(--text-3)]"
                          aria-hidden="true"
                        />
                      </span>
                    ) : (
                      <Chip tone={member.role === "owner" ? "accent" : undefined}>
                        {ROLE_LABEL[member.role]}
                      </Chip>
                    )}
                  </div>
                  <p className="text-[12px] leading-4 text-[var(--text-3)]">
                    Joined {formatDate(member.joinedAt)}
                  </p>
                  <div className="mt-auto flex items-end justify-between gap-3">
                    <p className="text-[12px] leading-5 text-[var(--text-2)]">{ROLE_HINT[member.role]}</p>
                    {canRemove && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 bg-[var(--bg-surface-2)]"
                        onClick={() => void remove(member._id)}
                        disabled={busyId === member._id}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Pending invites</h2>
          {team.invites.length > 0 && (
            <span className="tabular text-[12px] text-[var(--text-3)]">{team.invites.length}</span>
          )}
        </div>
        <div className="overflow-hidden rounded-[var(--r-lg)] bg-[var(--bg-surface)]">
          {team.invites.length === 0 ? (
            <p className="px-5 py-6 text-[13px] text-[var(--text-2)]">
              No pending invites. New invites show here until they are accepted or expire.
            </p>
          ) : (
            <ul>
              {team.invites.map((item) => (
                <li
                  key={item._id}
                  className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{item.email}</p>
                    <p className="text-[12px] text-[var(--text-3)]">
                      {ROLE_LABEL[item.role]} ·{" "}
                      {item.expired
                        ? `Expired ${formatDate(item.expiresAt)}`
                        : `Expires ${formatDate(item.expiresAt)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Chip tone={item.expired ? "warn" : undefined}>
                      {item.expired ? "Expired" : "Pending"}
                    </Chip>
                    {canManage && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="bg-[var(--bg-surface-2)]"
                        disabled={busyId === item._id}
                        onClick={() => void revoke(item._id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
