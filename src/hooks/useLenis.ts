import Lenis from "lenis";
import { useEffect } from "react";

let lenis: Lenis | null = null;

/** Smooth scrolling. Skipped for people who asked for less motion. */
export function useLenis(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
    let id = requestAnimationFrame(function loop(t) {
      lenis?.raf(t);
      id = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(id);
      lenis?.destroy();
      lenis = null;
    };
  }, [enabled]);
}

export function holdScroll(hold: boolean) {
  document.documentElement.classList.toggle("held", hold);
  if (hold) lenis?.stop();
  else lenis?.start();
}

export function goTo(act: string) {
  const el = document.querySelector<HTMLElement>(`[data-act="${act}"]`);
  if (!el) return;
  const top = el.getBoundingClientRect().top + scrollY + 2;
  if (lenis) lenis.scrollTo(top, { duration: 2, force: true, easing: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2) });
  else window.scrollTo({ top });
}
