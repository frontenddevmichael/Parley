import { Suspense, lazy } from "react";
import { useLocation } from "react-router-dom";
import { PageLoader } from "@/components/ui/PageLoader";

const ClerkApp = lazy(() => import("./ClerkApp"));
const LandingPublic = lazy(() =>
  import("@/features/marketing/LandingPublic").then((module) => ({ default: module.LandingPublic })),
);
const PricingRoute = lazy(() => import("@/features/marketing/PricingRoute"));

/** True when Clerk has likely stored a session cookie on this domain. */
function hasSessionHint(): boolean {
  if (typeof document === "undefined") return false;
  const cookie = document.cookie;
  const uat = cookie.match(/(?:^|;\s*)__client_uat=([^;]*)/);
  if (uat && uat[1] !== "0") return true;
  return /(?:^|;\s*)__session=[^;]+/.test(cookie);
}

/**
 * Picks the bundle for the current route. Signed-out visitors on `/` get the
 * landing page alone (no Clerk, no Convex); every other route loads the app.
 */
export function Root() {
  const location = useLocation();
  const hint = hasSessionHint();
  const publicPath = location.pathname === "/" || location.pathname === "/pricing";
  if (publicPath && !hint) {
    const blank = <div className="min-h-screen bg-[var(--bg-canvas)]" aria-busy="true" />;
    return (
      <Suspense fallback={blank}>
        {location.pathname === "/pricing" ? <PricingRoute /> : <LandingPublic />}
      </Suspense>
    );
  }
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
          <PageLoader />
        </div>
      }
    >
      <ClerkApp signedInHint={hint} />
    </Suspense>
  );
}
