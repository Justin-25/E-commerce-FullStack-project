import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { cn } from "@/lib/cn";

// Figma: tabs with an underline on desktop, round chips on phones. Links (each is an address, so Back and shared links
// work), not tab panels.
const TAB = "inline-flex h-9 items-center whitespace-nowrap rounded-full px-3.5 type-label-m lg:h-auto lg:rounded-none lg:px-0 lg:py-3";
const TAB_OFF =
  "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle lg:bg-transparent lg:inset-ring-0 lg:type-body-s lg:text-text-secondary lg:hover:bg-transparent lg:hover:text-text-primary";
const TAB_ON = "bg-bg-inverse text-text-inverse lg:bg-transparent lg:text-text-primary lg:shadow-[inset_0_-2px_0_var(--color-border-focus)]";

export type LinkTab = {
  key: string;
  to: string;
  label: string;
  /** " (148)" after the label; on phones only with `countOnPhones`. */
  count?: string;
  current: boolean;
};

/**
 * A row of tabs that are links ("All", "To ship (1)"…), named for screen readers by `label`. On phones the row scrolls
 * sideways, and it starts where the current tab shows (the last of five would be off the screen).
 */
export function LinkTabs({ label, tabs, countOnPhones = false, className }: { label: string; tabs: LinkTab[]; countOnPhones?: boolean; className?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const current = tabs.find((t) => t.current)?.key;
  useEffect(() => {
    const ul = list.current;
    const tab = ul?.querySelector<HTMLElement>("[aria-current]");
    if (!ul || !tab) return;
    const show = () => {
      const [row, box] = [ul.getBoundingClientRect(), tab.getBoundingClientRect()];
      // Only the row moves (scrollIntoView could also move the page), and only when the tab isn't fully in it.
      if (box.left < row.left || box.right > row.right) ul.scrollLeft += box.left - row.left - (row.width - box.width) / 2;
    };
    // Now, and whenever a tab's width changes: the counts and the web font arrive a moment after the page.
    const sizes = new ResizeObserver(show);
    for (const li of ul.children) sizes.observe(li);
    return () => sizes.disconnect();
  }, [current]);
  return (
    <nav aria-label={label} className={className}>
      <ul ref={list} className="flex gap-2 overflow-x-auto [scrollbar-width:none] lg:gap-7 lg:shadow-[inset_0_-1px_0_var(--color-border-default)]">
        {tabs.map((t) => (
          <li key={t.key} className="shrink-0">
            <Link to={t.to} aria-current={t.current ? "page" : undefined} className={cn(TAB, t.current ? TAB_ON : TAB_OFF)}>
              {t.label}
              {/* A flex item drops its leading space on screen, so the gap is a margin (the space stays for screen readers). */}
              {t.count && <span className={cn("ml-1", !countOnPhones && "max-lg:hidden")}>{t.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
