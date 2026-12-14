import { useEffect, useRef, useState, type AriaAttributes, type CSSProperties, type ElementType, type ReactNode } from "react";
import { prefersReducedMotion } from "./motionUtils";

/**
 * Motion rules (project rule): subtle; sections fade in with a short slide-up the first time they scroll into view;
 * lists stagger by 50–100 ms (capped); 150–400 ms ease-out; only opacity and transform; nothing for people who ask
 * for reduced motion; content never waits on an animation.
 *
 * <Reveal> starts visible. Only a section that is still below the fold when it mounts is hidden, then shown once as
 * it scrolls in, so without JavaScript, with reduced motion, or for whatever is on screen at load, nothing is ever
 * hidden. The look lives in index.css ([data-reveal]).
 */
export function Reveal({ as: Tag = "div", delay = 0, className, children, ...aria }: { as?: ElementType; delay?: number; className?: string; children: ReactNode } & AriaAttributes) {
  const ref = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<"shown" | "hidden" | "revealed">("shown");

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // on screen already: no animation
    setState("hidden");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("revealed");
          io.disconnect(); // once
        }
      },
      { rootMargin: "0px 0px -10% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const style: CSSProperties | undefined = delay ? { transitionDelay: `${delay}ms` } : undefined;
  return (
    <Tag ref={ref} data-reveal={state} className={className} style={style} {...aria}>
      {children}
    </Tag>
  );
}
