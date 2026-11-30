/** The first thing a keyboard user reaches: jumps past the header straight to the page (every layout's <main id="main">). */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only z-[60] rounded-md bg-bg-inverse px-4 py-2 type-label-m text-text-inverse focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
    >
      Skip to content
    </a>
  );
}
