import { Navigate } from "react-router-dom";
import { SignIn } from "@clerk/react";
import { useConvexAuth } from "convex/react";
import { Logo } from "@/components/ui/Logo";
import { BlurFade } from "@/components/motion/Reveal";
import { useTheme } from "@/lib/theme";
import { clerkVariables } from "@/lib/clerkAppearance";

/** Sign-in screen. Clerk owns the form; the shell keeps the Parley framing. */
export function Login() {
  const { isAuthenticated } = useConvexAuth();
  const { resolved } = useTheme();

  if (isAuthenticated) return <Navigate to="/app" replace />;

  return (
    <BlurFade className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <Logo size={20} className="text-[var(--text-1)]" />
        <span className="text-[17px] font-semibold tracking-[-0.01em]">Parley</span>
      </div>
      <SignIn
        routing="hash"
        appearance={{
          variables: clerkVariables(resolved),
          elements: { socialButtons: { display: "none" }, dividerRow: { display: "none" } },
        }}
      />
      <p className="mt-5 max-w-[400px] text-center text-[12px] leading-4 text-[var(--text-3)]">
        By continuing you agree to keep customer conversations private.
      </p>
    </BlurFade>
  );
}
