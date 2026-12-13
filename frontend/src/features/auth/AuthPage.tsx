import { useCallback, useLayoutEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Languages } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { t, type Lang } from "@/features/landing/i18n";

/**
 * AuthPage — sign in / create account. Real credentials only; when the backend
 * is unreachable the page says so plainly. No fake authentication, ever.
 */

const LANG_KEY = "teka.lang";

function readLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === "fa" || stored === "en") return stored;
    return (navigator.language ?? "").toLowerCase().startsWith("fa") ? "fa" : "en";
  } catch {
    return "en";
  }
}

const AUTH_FEATURES: ReadonlyArray<string> = ["auth.f1", "auth.f2", "auth.f3"];

type Tab = "signin" | "signup";

export default function AuthPage() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);
  const register = useAuth((s) => s.register);
  const loading = useAuth((s) => s.loading);
  const backendDown = useAuth((s) => s.backendDown);

  const [lang, setLang] = useState<Lang>(readLang);
  const [tab, setTab] = useState<Tab>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === "fa" ? "rtl" : "ltr";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* storage unavailable */
    }
  }, [lang]);

  const tr = useCallback((key: string) => t(lang, key), [lang]);
  const toggleLang = useCallback(() => setLang((l) => (l === "en" ? "fa" : "en")), []);
  const display = lang === "fa" ? "font-fa" : "font-display";

  const extractError = useCallback(
    (err: ApiError): string => {
      if (err.errors) {
        const fieldMsgs = Object.values(err.errors).flat().join(" · ");
        if (fieldMsgs) return fieldMsgs;
      }
      return err.message;
    },
    [],
  );

  const onSubmit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (tab === "signup" && password !== confirm) {
      setError(tr("auth.errMismatch"));
      return;
    }
    try {
      if (tab === "signin") {
        await login(email, password);
        toast("success", tr("auth.toastIn"));
      } else {
        await register(name, email, password);
        toast("success", tr("auth.toastUp"));
      }
      navigate("/app");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(extractError(err));
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(tr("auth.errGeneric"));
      }
    }
  };

  const tabs: ReadonlyArray<{ id: Tab; label: string }> = [
    { id: "signin", label: tr("auth.signin") },
    { id: "signup", label: tr("auth.signup") },
  ];

  return (
    <div className={cn("flex min-h-screen bg-bg text-ink", lang === "fa" && "font-fa")}>
      {/* left visual panel */}
      <aside className="relative hidden w-[44%] flex-col justify-between overflow-hidden border-e border-line bg-bg-2 p-12 lg:flex">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 left-[-6rem] size-[26rem] rounded-full bg-violet/25 blur-[120px] animate-aurora" />
          <div className="absolute bottom-[-8rem] right-[-4rem] size-[24rem] rounded-full bg-cyber/20 blur-[120px] animate-aurora [animation-delay:-8s]" />
        </div>

        <div className="relative flex items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-violet to-cyber font-display font-bold text-white shadow-glow-violet" aria-hidden>
            T
          </span>
          <span className="font-display text-sm font-semibold tracking-[0.22em]">
            TEKA <span className="text-ink-muted">UNIVERSE</span>
          </span>
        </div>

        <div className="relative">
          <p className={cn("tk-gradient-text text-4xl leading-tight font-semibold", display)}>
            {tr("hero.title1")}
            <br />
            {tr("hero.title2")}
          </p>
          <ul className="mt-10 space-y-4">
            {AUTH_FEATURES.map((key) => (
              <li key={key} className="flex items-center gap-3 text-sm text-ink-muted">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-violet/30 bg-violet/10">
                  <Check className="size-3 text-violet-soft" aria-hidden />
                </span>
                {tr(key)}
              </li>
            ))}
          </ul>
        </div>

        <p className={cn("relative font-mono text-2xs tracking-[0.3em] text-ink-muted/70")}>
          {tr("hero.eyebrow")}
        </p>
      </aside>

      {/* right auth panel */}
      <main className="relative flex flex-1 items-center justify-center px-6 py-14">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden">
          <div className="absolute -top-32 right-[-6rem] size-[24rem] rounded-full bg-violet/20 blur-[120px]" />
          <div className="absolute bottom-[-8rem] left-[-6rem] size-[24rem] rounded-full bg-cyber/15 blur-[120px]" />
        </div>

        <div className="relative w-full max-w-md animate-scale-in">
          <div className="mb-5 flex items-center justify-between lg:justify-end">
            <span className="flex items-center gap-2.5 lg:hidden">
              <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-violet to-cyber font-display text-xs font-bold text-white" aria-hidden>
                T
              </span>
              <span className="font-display text-xs font-semibold tracking-[0.22em]">TEKA UNIVERSE</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleLang}
              icon={<Languages className="size-3.5" />}
              aria-label="Toggle language"
            >
              {lang === "en" ? "فارسی" : "EN"}
            </Button>
          </div>

          <div className="tk-panel rounded-2xl p-8 shadow-e3">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-bg-2 p-1" role="tablist" aria-label={tr("auth.signin")}>
              {tabs.map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === tb.id}
                  onClick={() => {
                    setTab(tb.id);
                    setError(null);
                  }}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm transition-colors",
                    tab === tb.id ? "bg-surface-2 text-ink shadow-e1" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {tb.label}
                </button>
              ))}
            </div>

            <h1 className={cn("mt-6 font-display text-2xl font-semibold", display)}>
              {tab === "signin" ? tr("auth.inTitle") : tr("auth.upTitle")}
            </h1>

            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              {tab === "signup" ? (
                <div>
                  <Label>{tr("auth.name")}</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={tr("auth.phName")}
                    autoComplete="name"
                    required
                  />
                </div>
              ) : null}

              <div>
                <Label>{tr("auth.email")}</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={tr("auth.phEmail")}
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <Label>{tr("auth.password")}</Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={tab === "signin" ? "current-password" : "new-password"}
                  required
                />
              </div>

              {tab === "signup" ? (
                <div>
                  <Label>{tr("auth.confirm")}</Label>
                  <Input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </div>
              ) : null}

              {error ? (
                <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                  {error}
                </div>
              ) : null}

              <Button type="submit" className="w-full" size="lg" loading={loading}>
                {tab === "signin" ? tr("auth.submitIn") : tr("auth.submitUp")}
              </Button>
            </form>

            {/* GitHub OAuth — the real redirect dance; the SPA never touches tokens */}
            <div className="mt-5">
              <div className="flex items-center gap-3" aria-hidden>
                <span className="h-px flex-1 bg-line" />
                <span className="text-2xs text-ink-muted">{tr("auth.or")}</span>
                <span className="h-px flex-1 bg-line" />
              </div>
              <a
                href="/api/v1/auth/github/start"
                className={cn(
                  "group mt-3 flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-line bg-surface-2/60 text-sm font-medium transition-all duration-300",
                  "hover:border-ink-muted/50 hover:bg-surface-2 hover:-translate-y-0.5 hover:shadow-e2 motion-safe:animate-rise-in",
                )}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="size-4 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-6" aria-hidden>
                  <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.26 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                </svg>
                {tr("auth.github")}
              </a>
              <p className="mt-2 text-center text-2xs text-ink-muted">{tr("auth.githubNote")}</p>
            </div>

            {backendDown ? (
              <div className="mt-6 rounded-xl border border-warning/30 bg-warning/5 p-4">
                <div className="flex items-center gap-2">
                  <Badge tone="warning">offline</Badge>
                  <span className="text-sm font-medium">The API server is unreachable</span>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">Sign-in is disabled until the backend answers. There is no demo data — everything in TEKA UNIVERSE is served live.</p>
              </div>
            ) : null}
          </div>

          <Link
            to="/"
            className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-3 rtl:rotate-180" aria-hidden />
            {tr("auth.back")}
          </Link>
        </div>
      </main>
    </div>
  );
}
