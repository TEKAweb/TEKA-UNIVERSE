import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/stores/auth";
import type { ReactNode } from "react";
import LandingPage from "@/features/landing/LandingPage";
import AuthPage from "@/features/auth/AuthPage";
import GithubCompletePage from "@/features/auth/GithubCompletePage";
import DashboardPage from "@/features/dashboard/DashboardPage";
import GeneratePage from "@/features/generate/GeneratePage";
import StudioPage from "@/features/studio/StudioPage";
import MotionLabPage from "@/features/motion-lab/MotionLabPage";
import SettingsPage from "@/features/settings/SettingsPage";
import { AdminPage } from "@/features/admin/AdminPage";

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

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/auth/github/complete" element={<GithubCompletePage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/app" element={<DashboardPage />} />
        <Route path="/generate" element={<GeneratePage />} />
        <Route path="/studio/:projectId" element={<StudioPage />} />
        <Route path="/motion-lab" element={<MotionLabPage />} />
        <Route path="/motion-lab/:projectId" element={<MotionLabPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
