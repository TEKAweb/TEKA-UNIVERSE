import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/stores/auth";
import type { ReactNode } from "react";
import LandingPage from "@/features/landing/LandingPage";
import AuthPage from "@/features/auth/AuthPage";
import GithubCompletePage from "@/features/auth/GithubCompletePage";
import { PaymentFailedPage, PaymentSuccessPage } from "@/features/payments/PaymentResultPage";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { t } from "@/i18n";

/* Route-level code splitting — the landing/auth surfaces stay tiny and the
 * heavy workspaces (studio, motion lab, admin) load on demand instead of
 * weighing down the initial bundle. */
const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage"));
const GeneratePage = lazy(() => import("@/features/generate/GeneratePage"));
const StudioPage = lazy(() => import("@/features/studio/StudioPage"));
const RecoveryPage = lazy(() => import("@/features/auth/RecoveryPage"));
const MotionLabPage = lazy(() => import("@/features/motion-lab/MotionLabPage"));
const SettingsPage = lazy(() => import("@/features/settings/SettingsPage"));
const AdminPage = lazy(() => import("@/features/admin/AdminPage").then((m) => ({ default: m.AdminPage })));

function RouteFallback() {
  return (
    <div className="min-h-[40vh] grid place-items-center">
      <div className="animate-pulse text-sm opacity-60" role="status" aria-live="polite">
        {t("common.loadingWorkspace")}
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initialized } = useAuth();
  if (!initialized) return null;
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

/** Admin routes are enforced server-side too — the client guard only avoids
 *  rendering an area the API would answer 403 for anyway. */
function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, initialized } = useAuth();
  if (!initialized) return null;
  if (!user) return <Navigate to="/auth" replace />;
  if (!user.is_admin) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

function lazyRoute(node: ReactNode, name: string) {
  return (
    <ErrorBoundary routeName={name}>
      <Suspense fallback={<RouteFallback />}>{node}</Suspense>
    </ErrorBoundary>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/auth/github/complete" element={<GithubCompletePage />} />
      <Route path="/reset-password" element={<RecoveryPage mode="reset" />} />
      <Route path="/verify-email" element={<RecoveryPage mode="verify" />} />
      {/* ZarinPal redirects here — public, because the gateway cannot send our session */}
      <Route path="/payment/success" element={<PaymentSuccessPage />} />
      <Route path="/payment/failed" element={<PaymentFailedPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/app" element={lazyRoute(<DashboardPage />, "dashboard")} />
        <Route path="/generate" element={lazyRoute(<GeneratePage />, "generate")} />
        <Route path="/studio/:projectId" element={lazyRoute(<StudioPage />, "studio")} />
        <Route path="/motion-lab" element={lazyRoute(<MotionLabPage />, "motion-lab")} />
        <Route path="/motion-lab/:projectId" element={lazyRoute(<MotionLabPage />, "motion-lab")} />
        <Route path="/settings" element={lazyRoute(<SettingsPage />, "settings")} />
        <Route path="/admin" element={<RequireAdmin>{lazyRoute(<AdminPage />, "admin")}</RequireAdmin>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
