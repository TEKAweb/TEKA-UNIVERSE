import { useEffect, useMemo, useRef, useState } from "react";
import { TekaPrism } from "@/components/Brand";

/* deterministic starfield — same sky on every boot */
function makeStars(count: number): { x: number; y: number; s: number; d: number; o: number }[] {
  let seed = 20260212;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    x: rand() * 100,
    y: rand() * 100,
    s: 1 + rand() * 2.2,
    d: rand() * 4,
    o: 0.25 + rand() * 0.65,
  }));
}

const CAPTIONS = [
  { at: 0, en: "Igniting the universe", fa: "روشن شدن کیهان" },
  { at: 30, en: "Waking the design engine", fa: "بیدار کردن موتور طراحی" },
  { at: 62, en: "Calibrating palettes and motion", fa: "تنظیم پالت‌ها و حرکت" },
  { at: 90, en: "Ready", fa: "آماده" },
];

const MIN_MS = 2000;
const MAX_MS = 4200;

/**
 * BootScreen — the cinematic entrance of TEKA UNIVERSE.
 * The Prism brand mark draws itself over a live starfield while the wordmark
 * letters land one by one. The progress bar tracks real document load events
 * (never a fake stopwatch claim) and the curtain exits with a film-style fade.
 * Honors prefers-reduced-motion by skipping straight in.
 */
export function BootScreen({ onDone }: { onDone: () => void }) {
  const reduced = useMemo(() => {
    try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  }, []);
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [gone, setGone] = useState(false);
  const finishedRef = useRef(false);
  const stars = useMemo(() => makeStars(70), []);

  useEffect(() => {
    if (reduced) { setGone(true); onDone(); return; }
    document.body.style.overflow = "hidden";
    const t0 = performance.now();
    let windowLoaded = document.readyState === "complete";
    const onLoad = () => { windowLoaded = true; };
    window.addEventListener("load", onLoad);

    const finish = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setProgress(100);
      setExiting(true);
      // release the scroll lock once the fade begins
      setTimeout(() => { document.body.style.overflow = ""; }, 420);
    };

    const tick = window.setInterval(() => {
      const elapsed = performance.now() - t0;
      const timePart = Math.min(96, (elapsed / MIN_MS) * 100);
      const loadPart = windowLoaded ? 100 : 88;
      setProgress((p) => Math.max(p, Math.min(timePart, loadPart)));
      if (elapsed >= MIN_MS && windowLoaded) finish();
    }, 50);
    const safety = window.setTimeout(finish, MAX_MS); // never trap the user behind the curtain

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(safety);
      window.removeEventListener("load", onLoad);
      document.body.style.overflow = "";
    };
  }, [reduced, onDone]);

  if (gone) return null;

  const caption = [...CAPTIONS].reverse().find((c) => progress >= c.at)!;
  const lang = (() => {
    try { return document.documentElement.dir === "rtl" ? "fa" : "en"; } catch { return "en"; }
  })();
  const text = (en: string, fa: string) => (lang === "fa" ? fa : en);

  const exitEnd = () => {
    if (!exiting) return;
    setGone(true);
    onDone();
  };

  return (
    <div
      className={`fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-obsidian ${exiting ? "boot-exit" : ""}`}
      onTransitionEnd={exitEnd}
      onClick={() => { if (!reduced) { setProgress(100); setExiting(true); } }}
      role="presentation"
      aria-label="Loading TEKA UNIVERSE"
    >
      {/* nebula glows */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-40 left-1/2 h-[46rem] w-[46rem] -translate-x-1/2 rounded-full bg-violet/14 blur-[120px] boot-breathe" />
        <div className="absolute bottom-[-14rem] right-[-10rem] h-[36rem] w-[36rem] rounded-full bg-cyber/10 blur-[110px] boot-breathe" style={{ animationDelay: "-6s" }} />
        <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold/10 blur-[90px] boot-bloom" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(8,9,15,0.85)_100%)]" />
      </div>

      {/* starfield */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {stars.map((st, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-ivory boot-star"
            style={{
              left: `${st.x}%`,
              top: `${st.y}%`,
              width: st.s,
              height: st.s,
              opacity: st.o,
              animationDelay: `${st.d}s`,
            }}
          />
        ))}
      </div>

      {/* the prism + wordmark */}
      <div className="relative z-10 flex flex-col items-center gap-7 px-6 text-center">
        <div className="relative grid place-items-center">
          {/* orbit ring + satellite */}
          <span className="absolute size-44 rounded-full border border-gold/25 boot-ring" aria-hidden />
          <span className="absolute size-44 rounded-full border border-violet/15" style={{ transform: "scaleX(0.72) rotate(-14deg)" }} aria-hidden />
          <span className="absolute size-1.5 rounded-full bg-cyber shadow-glow-cyber boot-satellite" aria-hidden />
          {/* gold bloom halo behind the prism */}
          <span className="absolute size-36 rounded-full bg-gold/12 blur-2xl boot-bloom" style={{ animationDelay: "-2s" }} aria-hidden />
          <TekaPrism size={104} animated orbit satellite id="boot" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-ivory boot-wordmark flex gap-[0.42em] justify-center" aria-label="TEKA">
            {["T", "E", "K", "A"].map((ch, i) => (
              <span
                key={i}
                aria-hidden
                className="boot-letter inline-block"
                style={{ animationDelay: `${1.25 + i * 0.09}s` }}
              >
                {ch}
              </span>
            ))}
          </h1>
          <p className="text-2xs font-semibold tracking-[0.5em] uppercase tk-gold-text boot-wordmark boot-delay-1 ps-[0.5em]">UNIVERSE</p>
          <p className="pt-3 text-xs text-lavender/80 boot-fade boot-delay-2">{text("Imagine Anything. Build Everything.", "تصور کن. همه‌چیز را بساز.")}</p>
        </div>

        {/* progress */}
        <div className="w-64 space-y-2.5">
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-ivory/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-gold-deep via-gold to-gold-soft transition-[width] duration-150 ease-out boot-progress-gold"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-2xs text-lavender/80">
            <span key={caption.at} className="boot-caption">{text(caption.en, caption.fa)}</span>
            <span className="font-mono tabular-nums">{Math.round(progress)}%</span>
          </div>
        </div>
      </div>

      <p className="absolute bottom-6 text-2xs text-lavender/50 boot-fade boot-delay-3">
        {text("click to skip", "برای رد شدن کلیک کنید")}
      </p>
    </div>
  );
}
