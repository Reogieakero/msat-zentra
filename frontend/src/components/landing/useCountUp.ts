"use client";

import * as React from "react";

/**
 * Counts a figure up to `target` once on mount (eased, rAF-driven) so the
 * landing's data displays read as live numbers instead of static labels.
 * `prefers-reduced-motion` snaps straight to the final value.
 */
export function useCountUp(
  target: number,
  options?: { duration?: number; delay?: number }
) {
  const duration = options?.duration ?? 1500;
  const delay = options?.delay ?? 0;
  const [value, setValue] = React.useState(0);

  React.useEffect(() => {
    // Reduced motion still snaps to the final figure, but through a frame
    // callback so the effect never writes state synchronously.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const frame = window.requestAnimationFrame(() => setValue(target));
      return () => window.cancelAnimationFrame(frame);
    }

    let raf = 0;
    let started = 0;
    const step = (now: number) => {
      if (!started) started = now;
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) raf = window.requestAnimationFrame(step);
    };

    const timer = window.setTimeout(() => {
      raf = window.requestAnimationFrame(step);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
    };
  }, [target, duration, delay]);

  return value;
}
