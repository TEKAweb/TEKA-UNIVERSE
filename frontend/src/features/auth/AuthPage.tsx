import { useCallback, useLayoutEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Eye, EyeOff, Languages } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { useMotion } from "@/design-system/motion";
import { TekaPrism } from "@/components/Brand";
import { t as landing, type Lang } from "@/features/landing/i18n";
import { useLocale, setLocale, localizedError } from "@/i18n";

/**
 * AuthPage — sign in / create account. Real credentials only; when the backend
 * is unreachable the page says so plainly. No fake authentication, ever.
 *
 * v1.6: the entry is cinematic but quiet — a slow aurora, a drafting grid that
 * fades out of the edges, and one glass card that owns the light. Every motion
 * degrades to a static frame under prefers-reduced-motion / "minimal".
 */


const AUTH_FEATURES: ReadonlyArray<string> = ["auth.f1", "auth.f2", "auth.f3"];

type Tab = "signin" | "signup";

/* ─────────────────────────── backdrop ─────────────────────────── */

function AuthBackdrop({ still }: { still: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* two slow aurora bodies + one counterweight */}
      <motion.div
        className="absolute size-[46rem] rounded-full bg-violet/25 blur-[150px]"
        style={{ insetInlineStart: "-12%", top: "-18%" }}
        animate={still ? undefined : { x: [0, 48, -24, 0], y: [0, -36, 24, 0], scale: [1, 1.08, 0.97, 1] }}
        transition={{ duration: 30, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute size-[40rem] rounded-full bg-cyber/20 blur-[140px]"
        style={{ insetInlineEnd: "-14%", bottom: "-22%" }}
        animate={still ? undefined : { x: [0, -40, 20, 0], y: [0, 30, -18, 0], scale: [1, 0.95, 1.06, 1] }}
        transition={{ duration: 36, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute size-[26rem] rounded-full bg-gold/10 blur-[120px]"
        style={{ insetInlineStart: "38%", top: "58%" }}
        animate={still ? undefined : { x: [0, 26, -18, 0], y: [0, -20, 16, 0] }}
        transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }}
      />
      {/* drafting grid — masked so it never reads as a checkerboard */}
      <div
        className="absolute inset-0 opacity-40 [mask-image:radial-gradient(70%_60%_at_50%_40%,black,transparent)]"
        style={{
          backgroundImage:
            "linear-gradient(rgb(var(--tk-line)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--tk-line)) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_0%,transparent_35%,rgb(var(--tk-bg)/0.75))]" />
    </div>
  );
}

/* ─────────────────────────── language toggle ─────────────────────────── */

function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  const motionKit = useMotion();
  return (
    <div className="tk-segment relative flex items-center gap-0.5 rounded-full p-0.5" role="group" aria-label="Language">
      {(["en", "fa"] as const).map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChange(code)}
            aria-pressed={active}
            className={cn(
              "relative flex h-7 items-center gap-1.5 rounded-full px-2.5 text-2xs font-medium transition-colors",
              active ? "text-ink" : "text-ink-muted hover:text-ink",
            )}
          >
            {active ? (
              <motion.span
                layoutId="tk-lang-pill"
                className="absolute inset-0 rounded-full bg-surface shadow-e1"
                transition={motionKit.spring}
              />
            ) : null}
            {code === "en" ? <Languages className="relative z-10 size-3" /> : null}
            <span className="relative z-10">{code === "en" ? "EN" : "فارسی"}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── page ─────────────────────────── */

export default function AuthPage() {
  const navigate = useNavigate();
  const motionKit = useMotion();
  const login = useAuth((s) => s.login);
  const register = useAuth((s) => s.register);
  const loading = useAuth((s) => s.loading);
  const backendDown = useAuth((s) => s.backendDown);

  const lang = useLocale() as Lang;
  const [tab, setTab] = useState<Tab>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* password recovery: email-only form; the API answers the same way whether or not the account exists */
  const [forgot, setForgot] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);

  /* the i18n store owns <html lang dir> and the stored preference */
  const tr = useCallback((key: string) => landing(lang, key), [lang]);
  const display = lang === "fa" ? "font-fa" : "font-display";

  const extractError = useCallback(
    (err: ApiError): string => {
      if (err.errors) {
        const localized = localizedError(err, lang);
      if (localized !== err.message) return localized;
      const fieldMsgs = Object.values(err.errors).flat().join(" · ");
      if (fieldMsgs) return fieldMsgs;
      }
      return err.message;
    },
    [],
  );

  const onForgot = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError(null);
    setForgotBusy(true);
    try {
      const r = await api.forgotPassword(email.trim());
      setForgotSent(true);
      setError(null);
      void r;
    } catch (err) {
      setError(localizedError(err as ApiError, lang));
    } finally {
      setForgotBusy(false);
    }
  };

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
    <div className={cn("relative flex min-h-screen overflow-hidden bg-bg text-ink", lang === "fa" && "font-fa")}>
      <AuthBackdrop still={motionKit.still} />

      {/* left visual panel */}
      <aside className="relative hidden w-[44%] flex-col justify-between overflow-hidden border-e border-line p-12 lg:flex">
        <motion.div
          className="relative flex items-center gap-3"
          initial={motionKit.still ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="grid size-10 place-items-center rounded-xl border border-line bg-surface/70 shadow-lux-sm">
            <TekaPrism size={26} glow={false} aura={false} id="auth-mark" />
          </span>
          <span className="font-display text-sm font-semibold tracking-[0.22em]">
            TEKA <span className="text-ink-muted">UNIVERSE</span>
          </span>
        </motion.div>

        <div className="relative">
          <motion.p
            className={cn("tk-gradient-text max-w-md text-4xl leading-tight font-semibold", display)}
            initial={motionKit.still ? false : { opacity: 0, y: 18, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          >
            {tr("hero.title1")}
            <br />
            {tr("hero.title2")}
          </motion.p>

          <ul className="mt-10 space-y-4">
            {AUTH_FEATURES.map((key, i) => (
              <motion.li
                key={key}
                className="flex items-center gap-3 text-sm text-ink-muted"
                initial={motionKit.still ? false : { opacity: 0, x: lang === "fa" ? 16 : -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.5, delay: 0.25 + i * 0.08, ease: [0.16, 1, 0.3, 1] }}
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-violet/30 bg-violet/10">
                  <Check className="size-3 text-violet-soft" aria-hidden />
                </span>
                {tr(key)}
              </motion.li>
            ))}
          </ul>
        </div>

        <motion.p
          className={cn("relative font-mono text-2xs tracking-[0.3em] text-ink-muted/70", display)}
          initial={motionKit.still ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.6 }}
        >
          {tr("hero.eyebrow")}
        </motion.p>
      </aside>

      {/* right auth panel */}
      <main className="relative flex flex-1 items-center justify-center px-6 py-14">
        <motion.div
          className="relative w-full max-w-md"
          initial={motionKit.still ? false : { opacity: 0, y: 26, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="mb-5 flex items-center justify-between gap-3 lg:justify-end">
            <span className="flex items-center gap-2.5 lg:hidden">
              <span className="grid size-7 place-items-center rounded-lg border border-line bg-surface/70">
                <TekaPrism size={18} glow={false} aura={false} id="auth-mark-sm" />
              </span>
              <span className="font-display text-xs font-semibold tracking-[0.22em]">TEKA UNIVERSE</span>
            </span>
            <LangToggle lang={lang} onChange={setLocale} />
          </div>

          <div className="tk-lux-glass relative overflow-hidden p-8">
            {/* border glow that follows the brand triad */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[20px] p-px"
              style={{
                background: "linear-gradient(160deg, rgb(var(--tk-primary) / 0.45), transparent 38%, transparent 68%, rgb(var(--tk-secondary) / 0.35))",
                WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                WebkitMaskComposite: "xor",
                maskComposite: "exclude",
              }}
            />

            {/* tabs */}
            <div className="relative grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-2/70 p-1" role="tablist" aria-label={tr("auth.signin")}>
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
                    "relative z-10 rounded-lg px-3 py-2 text-sm transition-colors",
                    tab === tb.id ? "text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {tab === tb.id ? (
                    <motion.span
                      layoutId="tk-auth-tab"
                      className="absolute inset-0 rounded-lg bg-surface shadow-e1"
                      transition={motionKit.spring}
                    />
                  ) : null}
                  <span className="relative z-10">{tb.label}</span>
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                initial={motionKit.still ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={motionKit.still ? { opacity: 0 } : { opacity: 0, y: -8, filter: "blur(3px)" }}
                transition={{ duration: motionKit.duration, ease: [0.16, 1, 0.3, 1] }}
              >
                <h1 className={cn("mt-6 font-display text-2xl font-semibold", display)}>
                  {tab === "signin" ? tr("auth.inTitle") : tr("auth.upTitle")}
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {tab === "signin"
                    ? landing(lang, "auth.subtitleIn")
                    : landing(lang, "auth.subtitleUp")}
                </p>

                {forgot ? (
                  <form className="mt-6 space-y-4" onSubmit={onForgot}>
                    <div>
                      <Label>{tr("auth.email")}</Label>
                      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required dir="ltr" />
                    </div>
                    {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
                    <Button type="submit" variant="primary" className="w-full" loading={forgotBusy} disabled={forgotSent}>{tr("auth.forgot.submit")}</Button>
                    {forgotSent ? <p role="status" className="text-xs text-success">{tr("auth.forgot.sent")}</p> : null}
                    <button type="button" onClick={() => { setForgot(false); setForgotSent(false); setError(null); }} className="text-xs text-ink-muted hover:text-ink hover:underline">
                      {tr("auth.backToSignIn")}
                    </button>
                  </form>
                ) : (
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
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={tab === "signin" ? "current-password" : "new-password"}
                        required
                        className="pe-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={landing(lang, "auth.showPassword")}
                        className="absolute end-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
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

                  <AnimatePresence>
                    {error ? (
                      <motion.div
                        role="alert"
                        initial={motionKit.still ? false : { opacity: 0, y: -6, height: 0 }}
                        animate={{ opacity: 1, y: 0, height: "auto" }}
                        exit={{ opacity: 0, y: -4, height: 0 }}
                        transition={{ duration: motionKit.duration }}
                        className="overflow-hidden rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
                      >
                        {error}
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  <Button type="submit" className="w-full" size="lg" loading={loading}>
                    {tab === "signin" ? tr("auth.submitIn") : tr("auth.submitUp")}
                  </Button>
                  {tab === "signin" ? (
                    <button type="button" onClick={() => { setForgot(true); setForgotSent(false); setError(null); }} className="text-xs text-violet-soft hover:underline">
                      {tr("auth.forgot.link")}
                    </button>
                  ) : null}
                </form>
                )}
              </motion.div>
            </AnimatePresence>

            {/* GitHub OAuth — the real redirect dance; the SPA never touches tokens */}
            <div className="mt-6">
              <div className="flex items-center gap-3" aria-hidden>
                <span className="h-px flex-1 bg-line" />
                <span className="text-2xs text-ink-muted">{tr("auth.or")}</span>
                <span className="h-px flex-1 bg-line" />
              </div>
              <a
                href="/api/v1/auth/github/start"
                className={cn(
                  "group mt-3 flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2/60 text-sm font-medium transition-all duration-300",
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
                  <Badge tone="warning">{landing(lang, "auth.offlineBadge")}</Badge>
                  <span className="text-sm font-medium">{landing(lang, "auth.offlineTitle")}</span>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">{landing(lang, "auth.offlineBody")}</p>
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
        </motion.div>
      </main>
    </div>
  );
}
