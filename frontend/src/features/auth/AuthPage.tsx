import { useCallback, useLayoutEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Languages } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { ApiError, apiMode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { t, type Lang } from "@/features/landing/i18n";

/**
 * AuthPage — sign in / create account.
 * Honest by design: when the backend is unreachable the page says so and offers
 * the explicit demo workspace path. No fake authentication, ever.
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
  const enterDemo = useAuth((s) => s.enterDemo);
  const loading = useAuth((s) => s.loading);
  const mode = useAuth((s) => s.mode);

  const [lang, setLang] = useState<Lang>(readLang);
  const [tab, setTab] = useState<Tab>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(apiMode() === "demo");
  const [demoBusy, setDemoBusy] = useState(false);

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
  const demoVisible = mode === "demo" || showDemo;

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
        if (err.status === 0 || err.code === "network_unreachable") {
          setShowDemo(true);
          if (err.code !== "demo_mode") setError(extractError(err));
        } else {
          setError(extractError(err));
        }
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(tr("auth.errGeneric"));
      }
    }
  };

  const onEnterDemo = async (): Promise<void> => {
    setDemoBusy(true);
    setError(null);
    try {
      await enterDemo();
      toast("info", tr("auth.toastDemo"));
      navigate("/app");
    } catch (err) {
      if (err instanceof ApiError) setError(extractError(err));
      else setError(tr("auth.errGeneric"));
    } finally {
      setDemoBusy(false);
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

            {demoVisible ? (
              <div className="mt-6 rounded-xl border border-warning/30 bg-warning/5 p-4">
                <div className="flex items-center gap-2">
                  <Badge tone="warning">{tr("auth.demoBadge")}</Badge>
                  <span className="text-sm font-medium">{tr("auth.demoTitle")}</span>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">{tr("auth.demoBody")}</p>
                <Button variant="outline" size="sm" className="mt-3 w-full" loading={demoBusy} onClick={onEnterDemo}>
                  {tr("auth.demoBtn")}
                </Button>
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
