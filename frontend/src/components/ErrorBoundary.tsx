import { Component, type ReactNode } from "react";
import { t } from "@/i18n";

/**
 * Route-level error boundary — a crashed feature (bad data, failed dynamic
 * import, renderer exception) shows an honest recovery screen instead of a
 * blank page. Every route's subtree is wrapped, so one broken feature never
 * takes the whole app down.
 */

interface Props { children: ReactNode; routeName?: string }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // one structured line for support triage — no user data, no secrets
    console.error(JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      boundary: this.props.routeName ?? "unknown",
      message: String(error?.message ?? error).slice(0, 300),
    }));
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="min-h-[60vh] grid place-items-center px-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-xl font-semibold">{t("error.title")}</h1>
          <p className="text-sm opacity-70">
            {t("error.body")}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              className="rounded-lg border px-4 py-2 text-sm hover:bg-white/5"
              onClick={() => this.setState({ error: null })}
            >
              {t("common.retry")}
            </button>
            <a
              className="rounded-lg border px-4 py-2 text-sm hover:bg-white/5"
              href="/app"
            >
              {t("error.backToDashboard")}
            </a>
          </div>
        </div>
      </div>
    );
  }
}
