import { useEffect, useRef } from "react";

/**
 * HeroCanvas — a tiny (~2KB) "universe" particle field.
 * 140 particles across 3 parallax depth planes in the violet/cyber palette,
 * slow drift, eased mouse parallax, twinkle via alpha oscillation and
 * connecting lines on the nearest plane only.
 *
 * Lifecycle: rAF loop pauses when the tab is hidden or the canvas leaves the
 * viewport; everything is cleaned up on unmount. Under prefers-reduced-motion
 * a single static frame is rendered and no loop is started.
 */

interface Particle {
  x: number; // normalized 0..1
  y: number;
  plane: 0 | 1 | 2; // 0 = nearest
  vx: number;
  vy: number; // normalized units per second
  r: number;
  c: string;
  tw: number; // twinkle phase
  tws: number; // twinkle speed
}

const COUNT = 140;
const COLORS = ["#8657FF", "#4B9DFF", "#F5F5FA"] as const;
const LINK_DIST = 120; // px, nearest plane only
const PLANE_DEPTH = [1, 0.55, 0.3] as const;
const PLANE_SPEED = [1, 0.55, 0.32] as const;
const PLANE_ALPHA = [0.62, 0.45, 0.3] as const;
const PLANE_RADIUS: ReadonlyArray<readonly [number, number]> = [
  [1.3, 2.4],
  [0.9, 1.6],
  [0.5, 1.1],
];

export default function HeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let running = false;
    let inView = true;
    const mouse = { tx: 0, ty: 0, x: 0, y: 0 };

    const rand = (a: number, b: number): number => a + Math.random() * (b - a);

    const particles: Particle[] = Array.from({ length: COUNT }, (_, i) => {
      const plane = (i % 3) as 0 | 1 | 2;
      const [rMin, rMax] = PLANE_RADIUS[plane];
      return {
        x: Math.random(),
        y: Math.random(),
        plane,
        vx: rand(-0.022, 0.022) * PLANE_SPEED[plane],
        vy: rand(-0.014, 0.014) * PLANE_SPEED[plane],
        r: rand(rMin, rMax),
        c: i % 9 === 0 ? COLORS[2] : i % 2 === 0 ? COLORS[0] : COLORS[1],
        tw: Math.random() * Math.PI * 2,
        tws: rand(0.5, 1.6),
      };
    });

    const draw = (now: number, dt: number): void => {
      ctx.clearRect(0, 0, w, h);
      const ease = Math.min(1, dt * 3);
      mouse.x += (mouse.tx - mouse.x) * ease;
      mouse.y += (mouse.ty - mouse.y) * ease;

      const near: Array<{ px: number; py: number }> = [];

      for (const p of particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x > 1.04) p.x = -0.04;
        if (p.x < -0.04) p.x = 1.04;
        if (p.y > 1.04) p.y = -0.04;
        if (p.y < -0.04) p.y = 1.04;

        const depth = PLANE_DEPTH[p.plane];
        const px = p.x * w + mouse.x * 28 * depth;
        const py = p.y * h + mouse.y * 20 * depth;
        if (p.plane === 0) near.push({ px, py });

        const twinkle = 0.55 + 0.45 * Math.sin(now * 0.001 * p.tws + p.tw);
        ctx.globalAlpha = PLANE_ALPHA[p.plane] * twinkle;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      /* connect near-plane particles only */
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS[0];
      for (let i = 0; i < near.length; i++) {
        for (let j = i + 1; j < near.length; j++) {
          const a = near[i]!;
          const b = near[j]!;
          const dx = a.px - b.px;
          const dy = a.py - b.py;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < LINK_DIST) {
            ctx.globalAlpha = (1 - d / LINK_DIST) * 0.16;
            ctx.beginPath();
            ctx.moveTo(a.px, a.py);
            ctx.lineTo(b.px, b.py);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const frame = (now: number): void => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      draw(now, dt);
      raf = requestAnimationFrame(frame);
    };

    const start = (): void => {
      if (running || reduced || !inView || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = (): void => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
    };

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduced) draw(performance.now(), 0.016);
    };

    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    if (reduced) {
      /* static field, no loop, no listeners beyond resize */
      return () => ro.disconnect();
    }

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting);
        if (inView) start();
        else stop();
      },
      { threshold: 0.02 },
    );
    io.observe(canvas);

    const onVisibility = (): void => {
      if (document.hidden) stop();
      else start();
    };
    const onMouse = (e: MouseEvent): void => {
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("mousemove", onMouse, { passive: true });
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("mousemove", onMouse);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
    />
  );
}
