import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader2, Star, TriangleAlert } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/primitives";

/**
 * GithubCompletePage — the landing point of the GitHub OAuth callback (v1.5).
 * Two honest paths:
 *  - success: `?exchange=<one-time code>` → POST /auth/github/exchange → session.
 *  - failure: `?error=<code>&message=<human reason>` → rendered as-is, nothing faked.
 * The one-time code lives 90 seconds server-side and is consumed on first use.
 */

export default function GithubCompletePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const completeGithub = useAuth((s) => s.completeGithub);
  const [error, setError] = useState<string | null>(params.get("error") ? params.get("message") ?? "GitHub sign-in could not be completed." : null);
  const [unlocked, setUnlocked] = useState(params.get("unlocked") === "1");
  const started = useRef(false);

  useEffect(() => {
    const code = params.get("exchange");
    if (!code || started.current) return;
    started.current = true; // StrictMode double-invoke guard — the code is single-use
    completeGithub(code)
      .then(() => {
        navigate("/app", { replace: true });
      })
      .catch((e: Error) => setError(e.message));
  }, [params, completeGithub, navigate]);

  const intent = params.get("intent");

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-6 text-ink">
      <div className="w-full max-w-md tk-panel rounded-2xl p-8 shadow-e3 motion-safe:animate-scale-in">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet to-cyber font-display text-sm font-bold text-white shadow-glow-violet" aria-hidden>
            T
          </span>
          <div>
            <h1 className="font-display text-lg font-semibold">GitHub sign-in</h1>
            <p className="text-2xs text-ink-muted">TEKA UNIVERSE · secure hand-off</p>
          </div>
        </div>

        {error ? (
          <div role="alert" className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              <div>
                <p className="text-sm font-medium text-danger">Sign-in did not complete</p>
                <p className="mt-1 text-xs text-ink-muted">{error}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => { window.location.href = "/api/v1/auth/github/start"; }} icon={<Loader2 className="size-4" />}>
                Try again
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => navigate("/auth", { replace: true })}>
                Back to sign-in
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5" role="status" aria-live="polite">
            <div className="flex items-center gap-3 rounded-xl border border-violet/30 bg-violet/10 p-4">
              <Loader2 className="size-4 animate-spin text-violet-soft" aria-hidden />
              <p className="text-sm text-ink-muted">Completing the GitHub hand-off — exchanging the one-time code for your session…</p>
            </div>
            {unlocked ? (
              <div className="flex items-center gap-3 rounded-xl border border-success/30 bg-success/10 p-4 motion-safe:animate-rise-in">
                <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                <p className="text-xs text-ink-muted">
                  <span className="font-medium text-success">Free plan unlocked</span> — GitHub verified the repository star through your own session.{" "}
                  <Star className="inline size-3 text-gold" aria-hidden />
                </p>
              </div>
            ) : null}
            {intent === "link" ? (
              <div className="flex items-center gap-2 text-2xs text-ink-muted">
                <Badge tone="violet">link mode</Badge> returning to your workspace with the new identity attached.
              </div>
            ) : null}
          </div>
        )}

        <Link to="/" className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink-muted transition-colors hover:text-ink">
          <ArrowLeft className="size-3 rtl:rotate-180" aria-hidden />
          Back to TEKA UNIVERSE
        </Link>
      </div>
    </div>
  );
}
