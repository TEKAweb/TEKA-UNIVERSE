import { useEffect, useState } from "react";
import { Link2, RefreshCw, Unlink, ShieldCheck, TriangleAlert } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { StarGateCard } from "./StarGateCard";

/**
 * GithubConnectionSection — the GitHub identity panel (v1.5).
 * Shows whether GitHub sign-in is configured (honest 503-path surfaced), the
 * linked account, and the link/unlink actions. Unlinking falls the star gate
 * back to the username scan, so the user is warned first.
 */

type Status = Awaited<ReturnType<typeof api.githubOauthStatus>>;

function GithubGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.26 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function GithubConnectionSection() {
  const refreshUser = useAuth((s) => s.refresh);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [linking, setLinking] = useState(false);

  const load = () => {
    setStatusError(null);
    api.githubOauthStatus()
      .then(setStatus)
      .catch((e) => setStatusError(e instanceof ApiError ? e.message : "Could not reach the GitHub configuration endpoint"));
  };

  useEffect(() => { load(); }, []);

  const link = async () => {
    setLinking(true);
    try {
      const { authorize_url } = await api.githubStartLink();
      window.location.href = authorize_url; // full redirect into the OAuth dance
    } catch (e) {
      toast("error", "Could not start GitHub linking", e instanceof ApiError ? e.message : undefined);
      setLinking(false);
    }
  };

  const unlink = async () => {
    setConfirmUnlink(false);
    try {
      const res = await api.githubUnlink();
      toast("success", "GitHub unlinked", res.message);
      await refreshUser();
      load();
    } catch (e) {
      toast("error", "Could not unlink", e instanceof ApiError ? e.message : undefined);
    }
  };

  const linked = status?.user?.linked ?? false;

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-2">
              <GithubGlyph className="size-5" />
            </span>
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                GitHub account
                {status === null ? (
                  <Badge tone="neutral">checking…</Badge>
                ) : linked ? (
                  <Badge tone="success"><ShieldCheck className="size-3" /> linked</Badge>
                ) : (
                  <Badge tone="neutral">not linked</Badge>
                )}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                {linked
                  ? <>Signed in as <span className="font-medium text-ink">@{status?.user?.username}</span> — star verification uses your own GitHub session, no username spoofing possible.</>
                  : "Linking lets you sign in with one click and verifies the repository star through GitHub itself."}
              </p>
              {status && !status.configured ? (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-2 text-2xs text-ink-muted">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                  GitHub sign-in is not configured on this deployment yet (missing server-side client secret). Nothing is faked — ask the operator to set GITHUB_CLIENT_SECRET.
                </p>
              ) : null}
              {statusError ? (
                <p className="mt-2 text-2xs text-danger">{statusError}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={load} icon={<RefreshCw className="size-3.5" />} aria-label="Refresh GitHub status">
              Refresh
            </Button>
            {linked ? (
              <Button variant="outline" size="sm" onClick={() => setConfirmUnlink(true)} icon={<Unlink className="size-3.5" />}>
                Unlink
              </Button>
            ) : (
              <Button size="sm" onClick={() => void link()} loading={linking} icon={<Link2 className="size-3.5" />}>
                Link GitHub
              </Button>
            )}
          </div>
        </div>
      </Card>

      <StarGateCard />

      <ConfirmDialog
        open={confirmUnlink}
        onClose={() => setConfirmUnlink(false)}
        onConfirm={() => void unlink()}
        title="Unlink GitHub account?"
        description="You will lose one-click sign-in, and star verification falls back to the public username scan (weaker, but still real). Your projects and credits are untouched."
        confirmLabel="Unlink"
      />
    </div>
  );
}
