import { UserProfile } from "@clerk/react";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useTheme } from "@/lib/theme";
import { clerkVariables } from "@/lib/clerkAppearance";

function initials(name: string | null | undefined): string {
  if (!name) return "P";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "P") + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** Account page: identity summary plus Clerk's profile, security and session management. */
export function Profile() {
  const me = useQuery(api.users.me);
  const { resolved } = useTheme();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Profile</h1>
        <p className="mt-1 text-[14px] leading-5 text-[var(--text-2)]">
          Your account, sign-in methods and active sessions.
        </p>
      </div>

      <div className="flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-4">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[13px] font-medium text-[var(--text-2)]"
        >
          {initials(me?.name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-5 font-medium">{me?.name ?? "Your account"}</p>
          {me?.email && <p className="truncate text-[13px] leading-4 text-[var(--text-3)]">{me.email}</p>}
        </div>
      </div>

      <UserProfile routing="hash" appearance={{ variables: clerkVariables(resolved) }} />
    </div>
  );
}
