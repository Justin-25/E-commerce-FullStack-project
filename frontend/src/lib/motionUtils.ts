/** True when the person asked their device for less motion (then nothing animates). */
export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The delay for item `index` in a list: `step` ms apart (kept within 50–100), stopping at `max` items so long lists don't drag. */
export const stagger = (index: number, step = 60, max = 6): number => Math.min(index, max) * Math.min(Math.max(step, 50), 100);
