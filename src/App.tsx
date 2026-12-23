import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { AppShell } from "./app/AppShell";
import { NotFound } from "./app/NotFound";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { CursorFX } from "./components/CursorFX";
import { Skeleton } from "./components/ui/Skeleton";
import { PageLoader } from "./components/ui/PageLoader";

// Every screen is its own chunk so /app does not download the whole product.
const Login = lazy(() => import("./features/auth/Login").then((m) => ({ default: m.Login })));
const Landing = lazy(() => import("./features/marketing/Landing").then((m) => ({ default: m.Landing })));
const PricingPublic = lazy(() =>
  import("./features/marketing/PricingPublic").then((m) => ({ default: m.PricingPublic })),
);
const Overview = lazy(() => import("./features/overview/Overview").then((m) => ({ default: m.Overview })));
const Builder = lazy(() => import("./features/builder/Builder").then((m) => ({ default: m.Builder })));
const BotsList = lazy(() => import("./features/bots/BotsList").then((m) => ({ default: m.BotsList })));
const TemplateGallery = lazy(() =>
  import("./features/templates/TemplateGallery").then((m) => ({ default: m.TemplateGallery })),
);
const Knowledge = lazy(() => import("./features/knowledge/Knowledge").then((m) => ({ default: m.Knowledge })));
const AddSources = lazy(() => import("./features/sources/AddSources").then((m) => ({ default: m.AddSources })));
const ReviewDeck = lazy(() => import("./features/review/ReviewDeck").then((m) => ({ default: m.ReviewDeck })));
const Sandbox = lazy(() => import("./features/sandbox/Sandbox").then((m) => ({ default: m.Sandbox })));
const Interview = lazy(() => import("./features/interview/Interview").then((m) => ({ default: m.Interview })));
const Personality = lazy(() => import("./features/settings/Personality").then((m) => ({ default: m.Personality })));
const Rules = lazy(() => import("./features/settings/Rules").then((m) => ({ default: m.Rules })));
const Catalog = lazy(() => import("./features/settings/Catalog").then((m) => ({ default: m.Catalog })));
const Payments = lazy(() => import("./features/payments/Payments").then((m) => ({ default: m.Payments })));
const Billing = lazy(() => import("./features/billing/Billing").then((m) => ({ default: m.Billing })));
const Team = lazy(() => import("./features/team/Team").then((m) => ({ default: m.Team })));
const AcceptInvite = lazy(() => import("./features/team/AcceptInvite").then((m) => ({ default: m.AcceptInvite })));
const Clients = lazy(() => import("./features/clients/Clients").then((m) => ({ default: m.Clients })));
const Settings = lazy(() => import("./features/settings/Settings").then((m) => ({ default: m.Settings })));
const Profile = lazy(() => import("./features/profile/Profile").then((m) => ({ default: m.Profile })));
const Report = lazy(() => import("./features/report/Report").then((m) => ({ default: m.Report })));
const Leads = lazy(() => import("./features/leads/Leads").then((m) => ({ default: m.Leads })));
const Inbox = lazy(() => import("./features/inbox/Inbox").then((m) => ({ default: m.Inbox })));
const Unanswered = lazy(() => import("./features/unanswered/Unanswered").then((m) => ({ default: m.Unanswered })));
const WidgetCustomizer = lazy(() =>
  import("./features/widget/WidgetCustomizer").then((m) => ({ default: m.WidgetCustomizer })),
);
const Channels = lazy(() => import("./features/channels/Channels").then((m) => ({ default: m.Channels })));
const Insights = lazy(() => import("./features/insights/Insights").then((m) => ({ default: m.Insights })));
const Ledger = lazy(() => import("./features/activity/Ledger").then((m) => ({ default: m.Ledger })));
const DevKit = lazy(() => import("./features/dev/DevKit").then((m) => ({ default: m.DevKit })));

function ScrollReset() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  return null;
}

function AuthLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
      <PageLoader />
    </div>
  );
}

/**
 * Links the Clerk identity to a users row (users.syncClerk) before rendering
 * anything that queries workspace data. Signed-out visitors pass straight
 * through so the route's own guard can redirect them to /login.
 */
function Provisioned({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const syncClerk = useMutation(api.users.syncClerk);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setReady(false);
      return;
    }
    let cancelled = false;
    syncClerk({})
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, syncClerk]);

  if (isLoading || (isAuthenticated && !ready)) return <AuthLoading />;
  return <>{children}</>;
}

/**
 * Gate for the app routes. Signed-in visitors (session cookie hint) get the
 * shell at once while Clerk resolves and users.syncClerk runs in the background;
 * everyone else waits for auth before the shell can redirect them to /login.
 */
function AppShellGate({ signedInHint }: { signedInHint: boolean }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const syncClerk = useMutation(api.users.syncClerk);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setReady(false);
      return;
    }
    let cancelled = false;
    syncClerk({})
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, syncClerk]);

  const syncing = isAuthenticated && !ready;
  if (!signedInHint && (isLoading || syncing)) return <AuthLoading />;
  return <AppShell syncing={syncing} />;
}

function BotsRoute() {
  const current = useQuery(api.workspaces.current);
  if (current === undefined) return <Skeleton className="h-40 w-full" />;
  if (!current) return <p className="text-[14px] text-[var(--text-3)]">Sign out and sign in again to create your workspace.</p>;
  return <BotsList workspaceId={current.workspace._id} />;
}

export default function App({ signedInHint = false }: { signedInHint?: boolean }) {
  const { isLoading } = useConvexAuth();
  return (
    <ErrorBoundary>
      <ScrollReset />
      <CursorFX />
      <Suspense fallback={<AuthLoading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/pricing" element={<PricingPublic />} />
          <Route path="/login" element={isLoading ? <AuthLoading /> : <Login />} />
          <Route path="/onboarding" element={<Provisioned><Builder /></Provisioned>} />
          <Route path="/app" element={<AppShellGate signedInHint={signedInHint} />}>
            <Route index element={<Overview />} />
            <Route path="bots" element={<BotsRoute />} />
            <Route path="templates" element={<TemplateGallery />} />
            <Route path="bots/:botId/knowledge" element={<Knowledge />} />
            <Route path="bots/:botId/knowledge/g/:group" element={<Knowledge />} />
            <Route path="bots/:botId/knowledge/f/:factId" element={<Knowledge />} />
            <Route path="bots/:botId/sources/new" element={<AddSources />} />
            <Route path="bots/:botId/sandbox" element={<Sandbox />} />
            <Route path="bots/:botId/interview" element={<Interview />} />
            <Route path="bots/:botId/personality" element={<Personality />} />
            <Route path="bots/:botId/rules" element={<Rules />} />
            <Route path="bots/:botId/catalog" element={<Catalog />} />
            <Route path="bots/:botId/widget" element={<WidgetCustomizer />} />
            <Route path="bots/:botId/channels" element={<Channels />} />
            <Route path="bots/:botId/review" element={<ReviewDeck />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="inbox/:conversationId" element={<Inbox />} />
            <Route path="unanswered" element={<Unanswered />} />
            <Route path="insights" element={<Insights />} />
            <Route path="payments" element={<Payments />} />
            <Route path="billing" element={<Billing />} />
            <Route path="team" element={<Team />} />
            <Route path="clients" element={<Clients />} />
            <Route path="settings" element={<Settings />} />
            <Route path="profile" element={<Profile />} />
            <Route path="leads" element={<Leads />} />
            <Route path="ask" element={<Navigate to="/app" replace />} />
            <Route path="activity" element={<Ledger />} />
          </Route>
          <Route path="/invite/:token" element={<Provisioned><AcceptInvite /></Provisioned>} />
          <Route path="/r/:token" element={<Report />} />
          <Route path="/dev/kit" element={import.meta.env.DEV ? <DevKit /> : <NotFound />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
