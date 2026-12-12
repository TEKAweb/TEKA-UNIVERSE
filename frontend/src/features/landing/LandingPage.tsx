import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check, ChevronDown, Github, History, Languages, MousePointerClick, Move, Palette as PaletteIcon,
  Play, Sparkles, SquareCode, Star,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, Kbd } from "@/components/ui/primitives";
import { useMagnetic, useReveal } from "@/hooks";
import { FONT_PAIRS, PALETTES, STYLE_DIRECTIONS, type Palette, type StyleDirection } from "@/lib/engine/registry";
import { TekaPrism } from "@/components/Brand";
import { cn, formatNumber } from "@/lib/utils";
import { t, type Lang } from "./i18n";
import HeroCanvas from "./HeroCanvas";

/**
 * LandingPage — the shop window of TEKA UNIVERSE.
 * Cinematic dark identity, bilingual EN/FA with full RTL, honest marketing.
 */

const LANG_KEY = "teka.lang";

/* ─────────────────────────── language plumbing ─────────────────────────── */

function readLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === "fa" || stored === "en") return stored;
    return (navigator.language ?? "").toLowerCase().startsWith("fa") ? "fa" : "en";
  } catch {
    return "en";
  }
}

function applyLang(lang: Lang): void {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === "fa" ? "rtl" : "ltr";
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* storage unavailable — language still applies for this session */
  }
}

function scrollToId(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

type Tr = (key: string) => string;
interface SectionProps {
  tr: Tr;
  lang: Lang;
}

/* ─────────────────────────── shared bits ─────────────────────────── */

function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useReveal<HTMLDivElement>({ delay });
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-2xs uppercase tracking-[0.3em] text-violet-soft">
      {children}
    </p>
  );
}

function Anchor({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={`#${id}`}
      onClick={(e) => {
        e.preventDefault();
        scrollToId(id);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

function LogoMark({ size = "size-8" }: { size?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center", size)} aria-hidden>
      <TekaPrism size={30} glow={false} aura={false} id="nav" />
    </span>
  );
}

/* Looping demo animations for the Motion Laboratory (scoped to this page). */
const MOTION_CSS = `
@keyframes tkFadeRiseLoop {
  0% { opacity: 0; transform: translateY(12px); }
  45% { opacity: 1; transform: translateY(0); }
  72% { opacity: 1; transform: translateY(0); }
  100% { opacity: 0; transform: translateY(-10px); }
}
@keyframes tkBlurRevealLoop {
  0% { opacity: 0.25; filter: blur(9px); }
  45% { opacity: 1; filter: blur(0); }
  72% { opacity: 1; filter: blur(0); }
  100% { opacity: 0.25; filter: blur(9px); }
}
.tk-demo-fade-rise { animation: tkFadeRiseLoop 3.4s cubic-bezier(0.2,0.8,0.2,1) infinite; }
.tk-demo-blur { animation: tkBlurRevealLoop 3.8s ease-in-out infinite; }
.tk-demo-char { animation: tkFadeRiseLoop 3.4s cubic-bezier(0.2,0.8,0.2,1) infinite backwards; }
`;

/* ─────────────────────────── data ─────────────────────────── */

const NAV_LINKS: ReadonlyArray<{ id: string; key: string }> = [
  { id: "product", key: "nav.product" },
  { id: "engine", key: "nav.engine" },
  { id: "studio", key: "nav.studio" },
  { id: "motion", key: "nav.motion" },
  { id: "pricing", key: "nav.pricing" },
];

const PIPELINE: ReadonlyArray<{ name: string; desc: string }> = [
  { name: "engine.s1", desc: "engine.s1d" },
  { name: "engine.s2", desc: "engine.s2d" },
  { name: "engine.s3", desc: "engine.s3d" },
  { name: "engine.s4", desc: "engine.s4d" },
  { name: "engine.s5", desc: "engine.s5d" },
  { name: "engine.s6", desc: "engine.s6d" },
  { name: "engine.s7", desc: "engine.s7d" },
  { name: "engine.s8", desc: "engine.s8d" },
  { name: "engine.s9", desc: "engine.s9d" },
  { name: "engine.s10", desc: "engine.s10d" },
];

const STUDIO_FEATURES: ReadonlyArray<{ icon: LucideIcon; key: string }> = [
  { icon: MousePointerClick, key: "studio.f1" },
  { icon: PaletteIcon, key: "studio.f2" },
  { icon: Move, key: "studio.f3" },
  { icon: SquareCode, key: "studio.f4" },
  { icon: History, key: "studio.f5" },
];

const MOTION_DEMOS: ReadonlyArray<{ title: string; desc: string; demo: "rise" | "blur" | "chars" | "shift" }> = [
  { title: "motion.c1", desc: "motion.c1d", demo: "rise" },
  { title: "motion.c2", desc: "motion.c2d", demo: "blur" },
  { title: "motion.c3", desc: "motion.c3d", demo: "chars" },
  { title: "motion.c4", desc: "motion.c4d", demo: "shift" },
];

/** direction → first palette of its registry pair (same pairs as STYLE_TO_PALETTE). */
const DIRECTION_PALETTE: Record<StyleDirection, string> = {
  minimal: "porcelain",
  luxury: "noir",
  editorial: "ivory",
  brutalist: "graphite",
  futuristic: "obsidian",
  glassmorphism: "midnight",
  neobrutalism: "candy",
  corporate: "porcelain",
  creative: "candy",
  experimental: "graphite",
  immersive3d: "obsidian",
  retrofuture: "crimson",
};

const DIRECTIONS = Object.keys(STYLE_DIRECTIONS) as StyleDirection[];

function previewStyle(dir: (typeof STYLE_DIRECTIONS)[StyleDirection], p: Palette): CSSProperties {
  const radius = Math.min(dir.radius, 18);
  const border =
    dir.border === "thick"
      ? `2px solid ${p.text}55`
      : dir.border === "glow"
        ? `1px solid ${p.accent}66`
        : `1px solid ${p.muted}40`;
  let shadow = "none";
  if (dir.shadow === "soft") shadow = `0 10px 26px -10px ${p.accent}66`;
  else if (dir.shadow === "hard") shadow = `5px 5px 0 ${p.text}1f`;
  else if (dir.shadow === "offset") shadow = `3px 3px 0 ${p.accent}80`;
  else if (dir.shadow === "glow") shadow = `0 0 22px ${p.accent}4d`;
  return { background: p.bg, borderRadius: radius, border, boxShadow: shadow };
}

interface Tier {
  name: string;
  credits: number;
  projects: number;
  features: string[];
  highlight?: boolean;
  star?: boolean;
}

const TIERS: ReadonlyArray<Tier> = [
  {
    name: "Free",
    credits: 200,
    projects: 3,
    features: ["pricing.f6", "pricing.f1", "pricing.f2", "pricing.f7"],
    star: true, // the Free plan unlocks with a verified GitHub star — enforced server-side
  },
  {
    name: "Pro",
    credits: 2000,
    projects: 50,
    features: ["pricing.f6", "pricing.f1", "pricing.f2", "pricing.f7", "pricing.f3", "pricing.f4"],
    highlight: true,
  },
  {
    name: "Business",
    credits: 6000,
    projects: 250,
    features: ["pricing.f6", "pricing.f1", "pricing.f2", "pricing.f7", "pricing.f3", "pricing.f4", "pricing.f5"],
  },
];

/* ─────────────────────────── nav ─────────────────────────── */

function SiteNav({ tr, lang, onToggleLang }: { tr: Tr; lang: Lang; onToggleLang: () => void }) {
  const navigate = useNavigate();
  return (
    <header className="tk-glass sticky top-0 z-50 border-b border-line">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
        <Anchor id="product" className="flex items-center gap-3">
          <LogoMark />
          <span className="font-display text-sm font-semibold tracking-[0.22em]">
            TEKA <span className="text-ink-muted">UNIVERSE</span>
          </span>
        </Anchor>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Sections">
          {NAV_LINKS.map((l) => (
            <Anchor
              key={l.id}
              id={l.id}
              className="text-sm text-ink-muted transition-colors hover:text-ink"
            >
              {tr(l.key)}
            </Anchor>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleLang}
            icon={<Languages className="size-3.5" />}
            aria-label="Toggle language"
          >
            {lang === "en" ? "فارسی" : "EN"}
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate("/auth")}>
            {tr("nav.cta")}
          </Button>
        </div>
      </div>
    </header>
  );
}

/* ─────────────────────────── hero ─────────────────────────── */

function Hero({ tr, lang }: SectionProps) {
  const navigate = useNavigate();
  const magneticA = useMagnetic<HTMLDivElement>(0.18);
  const magneticB = useMagnetic<HTMLDivElement>(0.12);
  const display = lang === "fa" ? "font-fa" : "font-display";

  return (
    <section id="product" className="relative isolate flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 pt-20">
      <HeroCanvas />

      {/* aurora blobs */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 left-[6%] size-[34rem] rounded-full bg-violet/25 blur-[130px] animate-aurora" />
        <div className="absolute right-[4%] top-1/4 size-[28rem] rounded-full bg-cyber/20 blur-[130px] animate-aurora [animation-delay:-7s]" />
        <div className="absolute bottom-[-12rem] left-[38%] size-[30rem] rounded-full bg-violet-deep/15 blur-[140px] animate-aurora [animation-delay:-13s]" />
        <div className="absolute left-1/2 top-1/3 size-[22rem] -translate-x-1/2 rounded-full bg-gold/10 blur-[120px] animate-aurora [animation-delay:-3s]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-bg" />
      </div>

      <div className="flex flex-col items-center gap-6 pb-16 text-center">
        <Reveal>
          <div className="animate-float-soft">
            <TekaPrism size={84} orbit satellite id="hero" />
          </div>
        </Reveal>
        <Reveal>
          <span className="tk-glass inline-flex items-center gap-2.5 rounded-full px-4 py-1.5 text-2xs tracking-[0.28em] text-ink-muted">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet opacity-75" />
              <span className="relative inline-flex size-1.5 rounded-full bg-violet" />
            </span>
            {tr("hero.eyebrow")}
          </span>
        </Reveal>

        <h1 className={cn("tk-gradient-text text-5xl leading-[1.06] sm:text-6xl md:text-7xl", display)}>
          <span className="block animate-rise-in">{tr("hero.title1")}</span>
          <span className="block animate-rise-in" style={{ animationDelay: "130ms" }}>
            {tr("hero.title2")}
          </span>
        </h1>

        <Reveal delay={220}>
          <p className="max-w-2xl text-base text-ink-muted md:text-lg">{tr("hero.sub")}</p>
        </Reveal>

        <Reveal delay={340} className="mt-2 flex flex-wrap items-center justify-center gap-4">
          <div ref={magneticA}>
            <Button size="lg" icon={<Sparkles className="size-4" />} onClick={() => navigate("/auth")}>
              {tr("hero.cta1")}
            </Button>
          </div>
          <div ref={magneticB}>
            <Button size="lg" variant="ghost" icon={<Play className="size-4" />} onClick={() => scrollToId("engine")}>
              {tr("hero.cta2")}
            </Button>
          </div>
        </Reveal>
      </div>

      <Reveal delay={520} className="absolute bottom-7 left-1/2 -translate-x-1/2">
        <Anchor
          id="engine"
          className="flex flex-col items-center gap-1.5 text-ink-muted transition-colors hover:text-ink"
        >
          <span className="text-2xs tracking-[0.3em]">{tr("hero.scroll")}</span>
          <ChevronDown className="size-4 animate-bounce" aria-hidden />
        </Anchor>
      </Reveal>
    </section>
  );
}

/* ─────────────────────────── capability ribbon ─────────────────────────── */

const MARQUEE_KEYS: ReadonlyArray<string> = [
  "mq.1", "mq.2", "mq.3", "mq.4", "mq.5", "mq.6",
  "mq.7", "mq.8", "mq.9", "mq.10", "mq.11", "mq.12",
];

/**
 * BrandMarquee — an infinite ribbon of real platform capabilities.
 * Every item is a shipped feature; the numbers strip underneath is computed
 * from the actual design registry, never invented.
 */
function BrandMarquee({ tr, lang }: SectionProps) {
  const numbers: ReadonlyArray<{ value: number; key: string }> = [
    { value: PIPELINE.length, key: "numbers.stages" },
    { value: DIRECTIONS.length, key: "numbers.directions" },
    { value: Object.keys(PALETTES).length, key: "numbers.palettes" },
    { value: Object.keys(FONT_PAIRS).length, key: "numbers.fonts" },
  ];
  return (
    <section aria-label="Platform capabilities" className="border-y border-line bg-bg-2/40">
      <div className="lux-marquee-mask overflow-hidden py-5">
        <div className="lux-marquee-track flex w-max items-center gap-10 px-5">
          {[...MARQUEE_KEYS, ...MARQUEE_KEYS].map((key, i) => (
            <span key={i} className="flex items-center gap-10 whitespace-nowrap">
              <span className="text-sm text-ink-muted">{tr(key)}</span>
              <span className="inline-block size-1.5 rotate-45 bg-gold/70" aria-hidden />
            </span>
          ))}
        </div>
      </div>
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-8 gap-y-2 border-t border-line/60 px-6 py-4 text-2xs text-ink-muted">
        {numbers.map((n) => (
          <span key={n.key} className="flex items-baseline gap-1.5">
            <span className="font-display text-base font-semibold tk-gold-text">{formatNumber(n.value, lang)}</span>
            {tr(n.key)}
          </span>
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────── engine ─────────────────────────── */

function EngineSection({ tr }: SectionProps) {
  const [active, setActive] = useState(false);

  const setupObserver = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setActive(true);
      },
      { threshold: 0.15 },
    );
    io.observe(node);
  }, []);

  return (
    <section id="engine" className="mx-auto max-w-7xl scroll-mt-20 px-6 py-24 md:py-32">
      <Reveal>
        <Eyebrow>{tr("engine.eyebrow")}</Eyebrow>
      </Reveal>
      <Reveal delay={80}>
        <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold md:text-5xl">{tr("engine.title")}</h2>
      </Reveal>
      <Reveal delay={160}>
        <p className="mt-4 max-w-2xl text-ink-muted">{tr("engine.sub")}</p>
      </Reveal>

      <div ref={setupObserver} className="relative mt-12">
        <div
          aria-hidden
          className={cn(
            "absolute inset-x-0 top-0 h-px origin-left bg-gradient-to-r from-violet via-cyber to-transparent transition-transform duration-1000 ease-standard rtl:origin-right",
            active ? "scale-x-100" : "scale-x-0",
          )}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {PIPELINE.map((step, i) => (
            <div
              key={step.name}
              style={{ transitionDelay: `${i * 60}ms` }}
              className={cn(
                "tk-panel rounded-xl p-4 transition-all duration-500 ease-standard",
                active ? "translate-y-0 border-violet/25 opacity-100" : "translate-y-5 opacity-0",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-2xs text-violet-soft">{String(i + 1).padStart(2, "0")}</span>
                <span
                  className={cn(
                    "size-1.5 rounded-full transition-colors duration-500",
                    active ? "bg-violet shadow-glow-violet" : "bg-line-strong",
                  )}
                />
              </div>
              <h3 className="mt-3 font-display text-sm font-semibold">{tr(step.name)}</h3>
              <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">{tr(step.desc)}</p>
            </div>
          ))}
        </div>
      </div>

      <Reveal delay={200} className="mt-8 flex items-center gap-2.5 text-xs text-ink-muted">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyber opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-cyber" />
        </span>
        {tr("engine.note")}
      </Reveal>
    </section>
  );
}

/* ─────────────────────────── studio ─────────────────────────── */

function StudioMock({ tr }: { tr: Tr }) {
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const reduced = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const onMove = (e: ReactMouseEvent<HTMLDivElement>): void => {
    if (reduced || !tiltRef.current) return;
    const rect = tiltRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    tiltRef.current.style.transform = `perspective(1100px) rotateX(${(-py * 5).toFixed(2)}deg) rotateY(${(px * 7).toFixed(2)}deg)`;
  };
  const onLeave = (): void => {
    if (tiltRef.current) tiltRef.current.style.transform = "";
  };

  const layers = ["w-14", "w-20", "w-10", "w-16", "w-12"];

  return (
    <div className="relative mb-8" onMouseMove={onMove} onMouseLeave={onLeave}>
      <div
        ref={tiltRef}
        className="tk-panel overflow-hidden rounded-2xl shadow-e3 transition-transform duration-200 ease-standard will-change-transform"
      >
        {/* window bar */}
        <div className="flex items-center gap-2 border-b border-line bg-bg-2/60 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-danger/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-warning/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-success/70" aria-hidden />
          <div className="ms-3 flex gap-1.5">
            <span className="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-2xs text-ink-muted">hero.tsx</span>
            <span className="hidden rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-2xs text-ink-muted sm:inline">tokens.json</span>
          </div>
        </div>

        {/* body: layers | canvas | inspector */}
        <div className="grid h-[300px] grid-cols-1 sm:grid-cols-[118px_1fr_128px]">
          <div className="hidden flex-col gap-1 border-e border-line bg-bg-2/40 p-2 sm:flex" aria-hidden>
            {layers.map((w, i) => (
              <div
                key={w}
                className={cn(
                  "flex items-center gap-2 rounded-md border px-2 py-1.5",
                  i === 1 ? "border-violet/30 bg-violet/10" : "border-transparent",
                )}
              >
                <span className={cn("size-2 rounded-sm", i === 1 ? "bg-violet" : "bg-ink-muted/40")} />
                <span className={cn("h-1.5 rounded-full bg-ink-muted/40", w)} />
              </div>
            ))}
          </div>

          <div className="p-4" aria-hidden>
            <div className="flex h-full flex-col justify-center gap-2 rounded-lg border border-line bg-gradient-to-br from-violet/20 via-transparent to-cyber/15 p-4">
              <div className="flex items-center justify-between">
                <span className="size-2.5 rounded-md bg-gradient-to-br from-violet to-cyber" />
                <span className="flex gap-1.5">
                  <span className="h-1 w-5 rounded-full bg-ink-muted/50" />
                  <span className="h-1 w-5 rounded-full bg-ink-muted/50" />
                  <span className="h-1 w-5 rounded-full bg-ink-muted/50" />
                </span>
              </div>
              <div className="mt-3 h-3 w-3/4 rounded bg-ink/70" />
              <div className="h-2 w-1/2 rounded bg-ink/40" />
              <div className="h-1.5 w-2/3 rounded bg-ink-muted/40" />
              <div className="mt-2 flex gap-2">
                <span className="h-6 w-16 rounded-md bg-gradient-to-r from-violet to-cyber shadow-glow-violet" />
                <span className="h-6 w-14 rounded-md border border-line" />
              </div>
            </div>
          </div>

          <div className="hidden flex-col gap-3 border-s border-line bg-bg-2/40 p-3 sm:flex" aria-hidden>
            <span className="font-mono text-2xs text-ink-muted">{tr("studio.inspector")}</span>
            <div className="flex gap-1.5">
              {["#8657FF", "#4B9DFF", "#F5F5FA", "#101321"].map((c) => (
                <span key={c} className="size-4 rounded-full border border-line" style={{ background: c }} />
              ))}
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-2">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-violet to-cyber" />
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-2">
              <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-violet to-cyber" />
            </div>
            <div className="flex items-center justify-between rounded-md border border-line px-2 py-1.5">
              <span className="h-1.5 w-10 rounded-full bg-ink-muted/40" />
              <span className="size-3 rounded-full bg-violet" />
            </div>
          </div>
        </div>
      </div>

      {/* floating chips */}
      <div className="tk-glass absolute -bottom-5 start-6 flex items-center gap-2 rounded-lg px-3 py-2 shadow-e2">
        <Kbd>Ctrl</Kbd>
        <Kbd>Z</Kbd>
        <span className="text-2xs text-ink-muted">{tr("studio.undoHint")}</span>
      </div>
      <div className="tk-glass absolute -top-4 end-8 flex items-center gap-2 rounded-lg px-3 py-1.5 shadow-e2">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-gold" />
        </span>
        <span className="text-2xs text-ink-muted">{tr("studio.mockHint")}</span>
      </div>
    </div>
  );
}

function StudioSection({ tr }: SectionProps) {
  return (
    <section id="studio" className="scroll-mt-20 border-t border-line bg-bg-2/40">
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-24 md:py-32 lg:grid-cols-2">
        <div>
          <Reveal>
            <Eyebrow>{tr("studio.eyebrow")}</Eyebrow>
          </Reveal>
          <Reveal delay={80}>
            <h2 className="mt-3 font-display text-3xl font-semibold md:text-5xl">{tr("studio.title")}</h2>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-4 max-w-xl text-ink-muted">{tr("studio.sub")}</p>
          </Reveal>
          <Reveal delay={240}>
            <ul className="mt-8 space-y-3.5">
              {STUDIO_FEATURES.map((f) => (
                <li key={f.key} className="flex items-center gap-3 text-sm text-ink-muted">
                  <span className="tk-panel grid size-8 shrink-0 place-items-center rounded-lg text-violet-soft">
                    <f.icon className="size-4" aria-hidden />
                  </span>
                  {tr(f.key)}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>

        <Reveal delay={140}>
          <StudioMock tr={tr} />
        </Reveal>
      </div>
    </section>
  );
}

/* ─────────────────────────── motion ─────────────────────────── */

function MotionDemo({ demo, tr }: { demo: "rise" | "blur" | "chars" | "shift"; tr: Tr }) {
  if (demo === "rise") {
    return <div className="tk-demo-fade-rise size-10 rounded-lg bg-gradient-to-br from-violet to-cyber shadow-glow-violet" />;
  }
  if (demo === "blur") {
    return <div className="tk-demo-blur size-12 rounded-full border border-cyber/40 bg-cyber/20" />;
  }
  if (demo === "chars") {
    return (
      <div className="flex gap-[3px]">
        {tr("nav.motion").toUpperCase().split("").map((ch, i) => (
          <span key={`${ch}-${i}`} className="tk-demo-char font-display text-xl font-semibold text-ink" style={{ animationDelay: `${i * 130}ms` }}>
            {ch}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div
      className="h-2.5 w-28 rounded-full animate-shimmer"
      style={{
        backgroundImage: "linear-gradient(90deg, #8657FF, #4B9DFF, #F5F5FA, #4B9DFF, #8657FF)",
        backgroundSize: "250% 100%",
      }}
    />
  );
}

function MotionSection({ tr }: SectionProps) {
  return (
    <section id="motion" className="mx-auto max-w-7xl scroll-mt-20 px-6 py-24 md:py-32">
      <Reveal>
        <Eyebrow>{tr("motion.eyebrow")}</Eyebrow>
      </Reveal>
      <Reveal delay={80}>
        <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold md:text-5xl">{tr("motion.title")}</h2>
      </Reveal>
      <Reveal delay={160}>
        <p className="mt-4 max-w-2xl text-ink-muted">{tr("motion.sub")}</p>
      </Reveal>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {MOTION_DEMOS.map((d, i) => (
          <Reveal key={d.title} delay={i * 90}>
            <div className="tk-panel h-full rounded-xl p-5 transition-colors hover:border-violet/30">
              <div className="grid h-28 place-items-center overflow-hidden rounded-lg border border-line bg-bg-2">
                <MotionDemo demo={d.demo} tr={tr} />
              </div>
              <h3 className="mt-4 font-display text-sm font-semibold">{tr(d.title)}</h3>
              <p className="mt-1 text-xs text-ink-muted">{tr(d.desc)}</p>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal delay={200} className="mt-8 flex items-center gap-2.5 text-xs text-ink-muted">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-violet" />
        </span>
        {tr("motion.note")}
      </Reveal>
    </section>
  );
}

/* ─────────────────────────── design universe ─────────────────────────── */

function DesignSection({ tr }: SectionProps) {
  return (
    <section id="design" className="scroll-mt-20 border-t border-line bg-bg-2/40">
      <div className="mx-auto max-w-7xl px-6 py-24 md:py-32">
        <Reveal>
          <Eyebrow>{tr("design.eyebrow")}</Eyebrow>
        </Reveal>
        <Reveal delay={80}>
          <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold md:text-5xl">{tr("design.title")}</h2>
        </Reveal>
        <Reveal delay={160}>
          <p className="mt-4 max-w-2xl text-ink-muted">{tr("design.sub")}</p>
        </Reveal>

        <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {DIRECTIONS.map((dirKey, i) => {
            const dir = STYLE_DIRECTIONS[dirKey];
            const palette = PALETTES[DIRECTION_PALETTE[dirKey]];
            return (
              <Reveal key={dirKey} delay={(i % 4) * 70}>
                <div
                  className="group rounded-xl border border-line bg-surface/50 p-3 transition-all duration-300 ease-standard hover:-translate-y-1 hover:border-violet/40 hover:shadow-[0_14px_44px_-12px_var(--pa)]"
                  style={{ "--pa": palette.accent } as CSSProperties}
                >
                  <div className="h-28 overflow-hidden p-3" style={previewStyle(dir, palette)} aria-hidden>
                    <div className="flex h-full flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="h-1.5 w-8 rounded-full" style={{ background: palette.accent }} />
                        <span className="h-1.5 w-5 rounded-full" style={{ background: palette.muted }} />
                      </div>
                      <div className="space-y-1.5">
                        <span className="block h-2 w-3/4" style={{ background: palette.text, opacity: 0.85, borderRadius: Math.min(dir.radius, 8) }} />
                        <span className="block h-1.5 w-1/2" style={{ background: palette.muted, opacity: 0.7 }} />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="h-5 w-14" style={{ background: palette.accent, borderRadius: Math.min(dir.radius, 10) }} />
                        <span className="h-5 w-10 border" style={{ borderColor: `${palette.muted}55`, borderRadius: Math.min(dir.radius, 10) }} />
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between px-1 pb-1">
                    <span className="font-display text-sm font-medium">{dir.label}</span>
                    <span className="font-mono text-2xs text-ink-muted">r{dir.radius}</span>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────── pricing ─────────────────────────── */

function PricingSection({ tr, lang }: SectionProps) {
  const navigate = useNavigate();
  return (
    <section id="pricing" className="mx-auto max-w-7xl scroll-mt-20 px-6 py-24 md:py-32">
      <Reveal className="text-center">
        <Eyebrow>{tr("pricing.eyebrow")}</Eyebrow>
      </Reveal>
      <Reveal delay={80} className="mt-3 flex justify-center">
        <h2 className="max-w-2xl text-center font-display text-3xl font-semibold md:text-5xl">{tr("pricing.title")}</h2>
      </Reveal>
      <Reveal delay={160} className="mt-4 flex justify-center">
        <p className="max-w-2xl text-center text-ink-muted">{tr("pricing.sub")}</p>
      </Reveal>

      <Reveal delay={220} className="mt-7 flex flex-col items-center gap-2">
        <Badge tone="warning">{tr("pricing.pendingBadge")}</Badge>
        <p className="max-w-xl text-center text-xs text-ink-muted">{tr("pricing.pendingNote")}</p>
      </Reveal>

      <div className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-3">
        {TIERS.map((tier, i) => (
          <Reveal key={tier.name} delay={i * 110} className="h-full">
            <div
              className={cn(
                "tk-panel relative flex h-full flex-col gap-5 rounded-2xl p-6 transition-colors",
                tier.highlight ? "border-gold/45 shadow-glow-gold" : "hover:border-violet/25",
              )}
            >
              {tier.highlight ? (
                <Badge tone="gold" className="absolute -top-3 left-1/2 -translate-x-1/2">
                  {tr("pricing.popular")}
                </Badge>
              ) : null}
              <h3 className="font-display text-lg font-semibold">{tier.name}</h3>
              <div>
                <div className="tk-gradient-text font-display text-3xl font-bold">
                  {formatNumber(tier.credits, lang)}
                </div>
                <div className="mt-1 text-xs text-ink-muted">
                  {tr("pricing.credits")} · {formatNumber(tier.projects, lang)} {tr("pricing.projects")}
                </div>
              </div>
              <ul className="flex-1 space-y-2.5">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-ink-muted">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-violet-soft" aria-hidden />
                    {tr(f)}
                  </li>
                ))}
              </ul>

              {tier.star ? (
                <a
                  href="https://github.com/TEKAweb/TEKA-UNIVERSE"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative block overflow-hidden rounded-xl border border-gold/40 bg-gradient-to-br from-gold/10 to-transparent p-3.5 transition-colors hover:border-gold/70"
                >
                  <span className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full bg-gold/15 blur-2xl transition-opacity group-hover:opacity-100" aria-hidden />
                  <span className="relative flex items-center gap-2 text-xs font-semibold text-gold">
                    <Star className="size-3.5 fill-gold/50" aria-hidden />
                    {tr("pricing.starCta")}
                    <Github className="size-3.5 opacity-70" aria-hidden />
                  </span>
                  <span className="relative mt-1.5 block text-2xs leading-relaxed text-ink-muted">
                    {tr("pricing.starNote")}
                  </span>
                </a>
              ) : null}

              <Button
                variant={tier.highlight ? "primary" : "outline"}
                className="w-full"
                onClick={() => navigate("/auth")}
              >
                {tr("pricing.cta")}
              </Button>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────── footer ─────────────────────────── */

function SiteFooter({ tr }: { tr: Tr }) {
  const resources: ReadonlyArray<{ key: string }> = [
    { key: "footer.docs" },
    { key: "footer.api" },
    { key: "footer.guides" },
  ];
  const company: ReadonlyArray<{ key: string }> = [
    { key: "footer.about" },
    { key: "footer.careers" },
    { key: "footer.contact" },
  ];

  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <LogoMark size="size-7" />
            <span className="font-display text-sm font-semibold tracking-[0.22em]">
              TEKA <span className="text-ink-muted">UNIVERSE</span>
            </span>
          </div>
          <p className="mt-4 max-w-xs text-sm text-ink-muted">
            {tr("hero.title1")} {tr("hero.title2")}
          </p>
          <p className="mt-4 max-w-xs text-2xs text-ink-muted/80">{tr("footer.lang")}</p>
        </div>

        <nav aria-label={tr("footer.product")}>
          <h4 className="font-mono text-2xs uppercase tracking-[0.25em] text-ink">{tr("footer.product")}</h4>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-muted">
            {NAV_LINKS.map((l) => (
              <li key={l.id}>
                <Anchor id={l.id} className="transition-colors hover:text-ink">
                  {tr(l.key)}
                </Anchor>
              </li>
            ))}
          </ul>
        </nav>

        <div aria-label={tr("footer.resources")}>
          <h4 className="font-mono text-2xs uppercase tracking-[0.25em] text-ink">{tr("footer.resources")}</h4>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-muted">
            {resources.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-2">
                {tr(r.key)}
                <Badge tone="neutral">{tr("footer.soon")}</Badge>
              </li>
            ))}
          </ul>
        </div>

        <div aria-label={tr("footer.company")}>
          <h4 className="font-mono text-2xs uppercase tracking-[0.25em] text-ink">{tr("footer.company")}</h4>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-muted">
            {company.map((c) => (
              <li key={c.key}>{tr(c.key)}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-line py-5 text-center text-2xs text-ink-muted">
        {tr("footer.rights")}
      </div>
    </footer>
  );
}

/* ─────────────────────────── page ─────────────────────────── */

export default function LandingPage() {
  const [lang, setLang] = useState<Lang>(readLang);

  useLayoutEffect(() => {
    applyLang(lang);
  }, [lang]);

  const tr = useCallback<Tr>((key: string) => t(lang, key), [lang]);
  const toggleLang = useCallback(() => setLang((l) => (l === "en" ? "fa" : "en")), []);

  return (
    <div className={cn("min-h-screen overflow-x-clip bg-bg text-ink", lang === "fa" && "font-fa")}>
      <style>{MOTION_CSS}</style>
      <SiteNav tr={tr} lang={lang} onToggleLang={toggleLang} />
      <main>
        <Hero tr={tr} lang={lang} />
        <BrandMarquee tr={tr} lang={lang} />
        <EngineSection tr={tr} lang={lang} />
        <StudioSection tr={tr} lang={lang} />
        <MotionSection tr={tr} lang={lang} />
        <DesignSection tr={tr} lang={lang} />
        <PricingSection tr={tr} lang={lang} />
      </main>
      <SiteFooter tr={tr} />
    </div>
  );
}
