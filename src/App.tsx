import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useConvexAuth } from "convex/react";
import { Login } from "./features/auth/Login";
import { AppShell } from "./app/AppShell";
import { Overview } from "./features/overview/Overview";
import { Onboarding } from "./features/onboarding/Onboarding";
import { BotsList } from "./features/bots/BotsList";
import { TemplateGallery } from "./features/templates/TemplateGallery";
import { Knowledge } from "./features/knowledge/Knowledge";
import { AddSources } from "./features/sources/AddSources";
import { ReviewDeck } from "./features/review/ReviewDeck";
import { Sandbox } from "./features/sandbox/Sandbox";
import { Interview } from "./features/interview/Interview";
import { Personality } from "./features/settings/Personality";
import { Rules } from "./features/settings/Rules";
import { Catalog } from "./features/settings/Catalog";
import { Payments } from "./features/payments/Payments";
import { Billing } from "./features/billing/Billing";
import { Team } from "./features/team/Team";
import { AcceptInvite } from "./features/team/AcceptInvite";
import { Clients } from "./features/clients/Clients";
import { Settings } from "./features/settings/Settings";
import { Profile } from "./features/profile/Profile";
import { Report } from "./features/report/Report";
import { Leads } from "./features/leads/Leads";
import { Inbox } from "./features/inbox/Inbox";
import { Unanswered } from "./features/unanswered/Unanswered";
import { WidgetCustomizer } from "./features/widget/WidgetCustomizer";
import { Channels } from "./features/channels/Channels";
import { Insights } from "./features/insights/Insights";
import { Ledger } from "./features/activity/Ledger";
import { DevKit } from "./features/dev/DevKit";
import { NotFound } from "./app/NotFound";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { Skeleton } from "./components/ui/Skeleton";
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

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
      <div className="flex w-full max-w-sm flex-col gap-3" aria-label="Checking your session">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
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

function BotsRoute() {
  const current = useQuery(api.workspaces.current);
  if (current === undefined) return <Skeleton className="h-40 w-full" />;
  if (!current) return <p className="text-[14px] text-[var(--text-3)]">Sign out and sign in again to create your workspace.</p>;
  return <BotsList workspaceId={current.workspace._id} />;
}

export default function App() {
  const { isLoading } = useConvexAuth();
  return (
    <ErrorBoundary>
      <ScrollReset />
      <Routes>
        <Route path="/" element={<Navigate to="/app" replace />} />
        <Route path="/login" element={isLoading ? <AuthLoading /> : <Login />} />
        <Route path="/onboarding" element={<Provisioned><Onboarding /></Provisioned>} />
        <Route path="/app" element={<Provisioned><AppShell /></Provisioned>}>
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
        <Route path="/app/bots/:botId/review" element={<ReviewDeck />} />
        <Route path="/invite/:token" element={<Provisioned><AcceptInvite /></Provisioned>} />
        <Route path="/r/:token" element={<Report />} />
        <Route path="/dev/kit" element={import.meta.env.DEV ? <DevKit /> : <NotFound />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
