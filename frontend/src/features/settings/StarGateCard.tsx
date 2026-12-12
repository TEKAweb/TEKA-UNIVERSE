/**
 * GitHub Star Gate — the Free plan unlocks the moment the user stars
 * TEKAweb/TEKA-UNIVERSE. Verification runs against the real GitHub API
 * (server-side); every outcome here is a real upstream answer, nothing is
 * simulated. Rendered on the dashboard, in Settings → Subscription and in
 * the Generate wizard when a run is blocked by the gate.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, ExternalLink, Github, Loader2, Star, TriangleAlert } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { StarGate } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { cn, formatNumber } from "@/lib/utils";

type Phase = "loading" | "locked" | "verifying" | "unlocked" | "error";

export function StarGateCard({ compact = false, className }: { compact?: boolean; className?: string }) {
  const [gate, setGate] = useState<StarGate | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [granted, setGranted] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setPhase((p) => (p === "loading" ? "loading" : p));
    setError(null);
    try {
      const g = await api.starGate();
      setGate(g);
      setPhase(g.verified ? "unlocked" : "locked");
      if (g.username && !username) setUsername(g.username);
    } catch {
      setError({ title: "Gate status unavailable", message: "Could not reach the star gate — check your connection and retry." });
      setPhase("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void load(); }, [load]);

  const verify = async () => {
    const name = username.trim();
    if (!name) {
      inputRef.current?.focus();
      return;
    }
    setPhase("verifying");
    setError(null);
    try {
      const r = await api.verifyStar(name);
      if (r.verified) {
        setGranted(r.credits_granted ?? null);
        setPhase("unlocked");
        await useAuth.getState().refresh();
        toast("success", "Free plan unlocked", `${formatNumber(r.credits_granted ?? 0)} credits are on your wallet — welcome aboard.`);
      } else {
        setPhase("locked");
        setError({ title: "Verification did not go through", message: "GitHub did not confirm the star. Try again." });
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === "star_not_found") {
        setPhase("locked");
        setError({
          title: "No star found for that account",
          message: e.message,
        });
      } else if (e instanceof ApiError && e.status === 429) {
        setPhase("locked");
        setError({ title: "Too many checks", message: "You are verifying too fast — wait a minute and try again." });
      } else {
        setPhase("error");
        setError({
          title: "Verification failed",
          message: e instanceof ApiError ? e.message : "Unexpected error — the check ran against GitHub and could not complete.",
        });
      }
    }
  };

  /* ── success state ── */
  if (phase === "unlocked") {
    return (
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border border-gold/40 bg-gradient-to-br from-gold/12 via-surface to-surface p-5",
          className,
        )}
        aria-live="polite"
      >
        <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-gold/15 blur-2xl" aria-hidden />
        <div className="flex items-start gap-3">
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full border border-gold/50 bg-gold/15 text-gold motion-safe:animate-star-burst">
            <BadgeCheck className="size-5" aria-hidden />
            <span className="absolute inset-0 rounded-full border border-gold/40 motion-safe:animate-ping-slow" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="tk-gold-text font-display text-lg font-bold">Free plan unlocked</p>
            <p className="mt-1 text-xs text-ink-muted">
              Star verified on <span className="text-ink">{gate?.username}</span>
              {gate?.verified_at ? ` · ${new Date(gate.verified_at).toLocaleDateString()}` : null}
              {granted ? <> · <span className="text-gold">+{formatNumber(granted)} credits granted</span></> : null}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ── loading skeleton ── */
  if (phase === "loading" && !gate) {
    return (
      <div className={cn("animate-pulse rounded-xl border border-line bg-surface p-5", className)} aria-busy="true">
        <div className="h-4 w-40 rounded bg-surface-2" />
        <div className="mt-3 h-3 w-72 rounded bg-surface-2" />
        <div className="mt-4 h-9 w-full max-w-sm rounded bg-surface-2" />
      </div>
    );
  }

  const locked = phase === "locked" || phase === "verifying";

  return (
    <div
      className={cn(
        "tk-gold-hairline relative overflow-hidden rounded-xl border border-gold/30 bg-gradient-to-br from-gold/8 via-surface to-surface",
        compact ? "p-4" : "p-5",
        className,
      )}
    >
      {/* ambient gold bloom */}
      <div className="pointer-events-none absolute -left-16 -top-16 size-48 rounded-full bg-gold/10 blur-3xl motion-safe:animate-gold-pulse" aria-hidden />

      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-gold/40 bg-gold/12 text-gold">
            <Star className="size-5 fill-gold/40" aria-hidden />
          </span>
          <div>
            <p className={cn("font-display font-bold", compact ? "text-md" : "text-lg")}>
              One star stands between you and the Free plan
            </p>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-muted">
              Star <span className="tk-gold-text font-medium">{gate?.repo ?? "TEKAweb/TEKA-UNIVERSE"}</span> on GitHub — your
              200 monthly credits + 150 welcome bonus unlock the second the star is verified. The check runs against GitHub,
              nothing is simulated.
            </p>
          </div>
        </div>
        <Badge tone="gold" className="shrink-0">Free plan locked</Badge>
      </div>

      <div className="relative mt-4 grid gap-3 md:grid-cols-[auto_1fr]">
        <Button
          variant="subtle"
          className="border-gold/40 text-gold hover:border-gold/70 hover:bg-gold/10"
          onClick={() => window.open(gate?.repo_url ?? "https://github.com/TEKAweb/TEKA-UNIVERSE", "_blank", "noopener,noreferrer")}
          icon={<Github className="size-4" aria-hidden />}
        >
          Star the repository
          <ExternalLink className="size-3 opacity-60" aria-hidden />
        </Button>

        <div className="flex gap-2">
          <Input
            ref={inputRef}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && phase !== "verifying") void verify(); }}
            placeholder="Your GitHub username"
            aria-label="GitHub username"
            className="h-10 max-w-60 border-gold/30 focus:border-gold/60 focus:ring-gold/25"
            autoComplete="off"
            spellCheck={false}
          />
          <Button
            onClick={() => void verify()}
            loading={phase === "verifying"}
            disabled={!username.trim()}
            className="shrink-0 bg-gradient-to-br from-gold to-gold-deep text-black shadow-glow-gold hover:brightness-110"
          >
            {phase === "verifying" ? "Verifying…" : "Verify star"}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="relative mt-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3" role="alert">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div className="text-xs">
            <p className="font-medium text-warning">{error.title}</p>
            <p className="mt-0.5 text-ink-muted">{error.message}</p>
          </div>
        </div>
      ) : null}

      <p className="relative mt-3 text-2xs leading-relaxed text-ink-muted">
        Verified against GitHub at the moment you press the button. Starring is free, takes one click, and keeps TEKA
        UNIVERSE honest and open — thank you for the support.
      </p>
    </div>
  );
}

/** Small loader used while the wizard blocks on the gate. */
export function StarGateSpinner() {
  return <Loader2 className="size-4 animate-spin text-gold" aria-hidden />;
}
