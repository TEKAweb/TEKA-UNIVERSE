import { useEffect, useRef } from "react";

/**
 * Spotlight hover — feeds --mx/--my CSS vars so .tk-spotlight can paint a
 * soft violet glow that follows the pointer (pure presentation, no state).
 */
export function useSpotlight<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        el.style.setProperty("--my", `${e.clientY - rect.top}px`);
      });
    };
    el.addEventListener("pointermove", onMove);
    return () => { el.removeEventListener("pointermove", onMove); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}

/**
 * Scroll reveal — adds .is-revealed when the element enters the viewport.
 * Staggered via --reveal-delay. Auto-degraded by prefers-reduced-motion (CSS).
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(options?: { delay?: number; once?: boolean; threshold?: number }) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (options?.delay) el.style.setProperty("--reveal-delay", `${options.delay}ms`);
    el.setAttribute("data-reveal", el.getAttribute("data-reveal") ?? "up");
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            if (options?.once !== false) io.unobserve(entry.target);
          } else if (options?.once === false) {
            entry.target.classList.remove("is-revealed");
          }
        });
      },
      { threshold: options?.threshold ?? 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

/** Magnetic hover — element gently follows the cursor (disabled on touch / reduced motion). */
export function useMagnetic<T extends HTMLElement = HTMLDivElement>(strength = 0.25) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.transform = `translate(${dx * strength}px, ${dy * strength}px)`;
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(raf);
      el.style.transform = "";
      el.style.transition = "transform .5s cubic-bezier(0.34,1.56,0.64,1)";
      setTimeout(() => { el.style.transition = ""; }, 500);
    };
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    return () => { el.removeEventListener("mousemove", onMove); el.removeEventListener("mouseleave", onLeave); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strength]);
  return ref;
}

/** Global keybinding helper (command palette, editor shortcuts). */
export function useHotkey(combo: { key: string; meta?: boolean; shift?: boolean; ctrl?: boolean }, handler: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const metaMatch = combo.meta ? (e.metaKey || e.ctrlKey) : true;
      const shiftMatch = combo.shift ? e.shiftKey : true;
      if (e.key.toLowerCase() === combo.key.toLowerCase() && metaMatch && shiftMatch) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combo.key, combo.meta, combo.shift, combo.ctrl]);
}
