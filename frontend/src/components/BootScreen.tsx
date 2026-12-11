import { useEffect, useMemo, useRef, useState } from "react";

/**
 * TEKA brand mark — the "T" sigil drawn from the Deep Obsidian identity.
 * The stem and the bar are drawn as strokes so the boot sequence can animate
 * them letter-by-letter, exactly like a film title.
 */

export function TekaMark({ size = 64, animated = false, glow = true, id = "teka" }: { size?: number; animated?: boolean; glow?: boolean; id?: string }) {
  const gradId = `${id}-grad`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden className="teka-mark">
      <defs>
        {/* userSpaceOnUse: lines have degenerate bounding boxes, objectBoundingBox gradients would not paint */}
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="56" y2="56">
          <stop offset="0" stopColor="#8657FF" />
          <stop offset="1" stopColor="#4B9DFF" />
        </linearGradient>
        {glow ? (
          <filter id={`${id}-glow`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        ) : null}
      </defs>
      <g
        stroke={`url(#${gradId})`}
        strokeWidth="7"
        strokeLinecap="round"
        filter={glow ? `url(#${id}-glow)` : undefined}
        style={animated ? ({
          strokeDasharray: 1,
          strokeDashoffset: 1,
          animation: "teka-draw 0.9s cubic-bezier(0.22,1,0.36,1) forwards",
        } as React.CSSProperties) : undefined}
      >
        {/* the bar */}
        <line
          x1="17" y1="19" x2="47" y2="19"
          pathLength={1}
          style={animated ? { animationDelay: "0.15s" } : undefined}
        />
        {/* the stem */}
        <line
          x1="32" y1="19" x2="32" y2="47"
          pathLength={1}
          style={animated ? { animationDelay: "0.45s" } : undefined}
        />
      </g>
    </svg>
  );
}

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
 * Shows the logo being drawn over a live starfield with a real progress bar
 * (real document load events, never a fake stopwatch claim) and exits with a
 * film-style fade. Honors prefers-reduced-motion by skipping straight in.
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

      {/* the sigil + wordmark */}
      <div className="relative z-10 flex flex-col items-center gap-7 px-6 text-center">
        <div className="relative grid place-items-center">
          {/* orbit ring */}
          <span className="absolute size-44 rounded-full border border-violet/20 boot-orbit" aria-hidden />
          <span className="absolute size-44 rounded-full border border-cyber/10" style={{ transform: "scaleX(0.72) rotate(-14deg)" }} aria-hidden />
          <span className="absolute size-1.5 rounded-full bg-cyber shadow-glow-cyber boot-satellite" aria-hidden />
          <TekaMark size={92} animated id="boot" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-[0.42em] text-ivory boot-wordmark ps-[0.42em]">TEKA</h1>
          <p className="text-2xs font-medium tracking-[0.5em] uppercase text-lavender boot-wordmark boot-delay-1 ps-[0.5em]">UNIVERSE</p>
          <p className="pt-3 text-xs text-lavender/80 boot-fade boot-delay-2">{text("Imagine Anything. Build Everything.", "تصور کن. همه‌چیز را بساز.")}</p>
        </div>

        {/* progress */}
        <div className="w-64 space-y-2.5">
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-ivory/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet to-cyber transition-[width] duration-150 ease-out boot-progress-glow"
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
