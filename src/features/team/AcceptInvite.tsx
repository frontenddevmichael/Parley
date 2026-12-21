import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

const ROLE_LABEL: Record<string, string> = {
  owner: "owner",
  admin: "admin",
  editor: "editor",
  viewer: "viewer",
};

export function AcceptInvite() {
  const params = useParams();
  const token = params.token ?? "";
  const navigate = useNavigate();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const invite = useQuery(api.team.inviteByToken, isAuthenticated && token ? { token } : "skip");
  const accept = useMutation(api.team.acceptInvite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <Skeleton className="h-40 w-full max-w-sm" />
      </div>
    );
  }

  const shell = (children: ReactNode) => (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
      <div className="w-full max-w-[420px] rounded-[var(--r-xl)] bg-[var(--bg-surface)] p-6 shadow-[var(--sh-2)]">
        {children}
      </div>
    </div>
  );

  if (!isAuthenticated) {
    return shell(
      <div className="flex flex-col gap-3">
        <h1 className="text-[20px] font-semibold leading-6">You have an invite</h1>
        <p className="text-[13px] leading-5 text-[var(--text-2)]">
          Sign in first, then open the invite link again to join the workspace.
        </p>
        <Link to="/login">
          <Button className="w-full">Sign in</Button>
        </Link>
      </div>,
    );
  }

  if (invite === undefined) {
    return shell(<Skeleton className="h-36 w-full" />);
  }

  if (invite === null) {
    return shell(
      <div className="flex flex-col gap-3">
        <p className="text-[12px] uppercase tracking-[0.08em] text-[var(--text-3)]">Parley invite</p>
        <h1 className="text-[20px] font-semibold leading-6">This invite link is not valid</h1>
        <p className="text-[13px] leading-5 text-[var(--text-2)]">
          It may have been revoked, or the link is incomplete. Ask the workspace admin for a new one.
        </p>
        <Link to="/app">
          <Button className="w-full">Go to my workspace</Button>
        </Link>
      </div>,
    );
  }

  const acceptInvite = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await accept({ token });
      navigate("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept the invite.");
      setBusy(false);
    }
  };

  const blocked = invite.accepted || invite.expired || !invite.emailMatches;

  return shell(
    <div className="flex flex-col gap-3">
      <p className="text-[12px] uppercase tracking-[0.08em] text-[var(--text-3)]">Parley invite</p>
      <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em]">
        Join {invite.workspaceName}
      </h1>
      <p className="text-[13px] leading-5 text-[var(--text-2)]">
        {invite.invitedByName ? `${invite.invitedByName} invited ` : "You were invited "}
        <strong>{invite.email}</strong> to join as {ROLE_LABEL[invite.role] ?? invite.role}.
      </p>
      {invite.accepted && (
        <p className="text-[13px] leading-5 text-[var(--text-2)]">
          This invite was already accepted. Open the workspace to continue.
        </p>
      )}
      {!invite.accepted && invite.expired && (
        <p className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]">
          This invite has expired. Ask the workspace admin for a new one.
        </p>
      )}
      {!invite.accepted && !invite.expired && !invite.emailMatches && (
        <p className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]">
          You are signed in with a different email address. Sign in as {invite.email} to accept this
          invite.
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
      {invite.alreadyMember || invite.accepted ? (
        <Button className="w-full" onClick={() => navigate("/app")}>
          Open Parley
        </Button>
      ) : (
        <Button
          className="w-full"
          disabled={blocked || busy}
          onClick={() => void acceptInvite()}
        >
          {busy ? "Joining…" : `Join as ${ROLE_LABEL[invite.role] ?? invite.role}`}
        </Button>
      )}
    </div>,
  );
}
