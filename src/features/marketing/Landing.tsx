import { Suspense, lazy } from "react";
import { Navigate } from "react-router-dom";
import { useConvexAuth } from "convex/react";

// The landing content is its own chunk so signed-in app routes never load it.
const LandingPublic = lazy(() =>
  import("./LandingPublic").then((module) => ({ default: module.LandingPublic })),
);

const blank = <div className="min-h-screen bg-[var(--bg-canvas)]" aria-busy="true" />;

/** Landing route inside Clerk: sends signed-in users to the app, else shows the page. */
export function Landing() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isLoading) return blank;
  if (isAuthenticated) return <Navigate to="/app" replace />;
  return <Suspense fallback={blank}><LandingPublic /></Suspense>;
}
