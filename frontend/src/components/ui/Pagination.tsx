import type { ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { pageItems } from "@/lib/pageItems";

const box = "inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-3 type-label-m";
const idle = "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle";

type Props = {
  page: number;
  totalPages: number;
  /** What the list is called for screen readers ("Pages", "Review pages"). */
  label?: string;
  className?: string;
} & (
  | { /** Real links: each page has its own address (search results). */ hrefFor: (page: number) => string; onNavigate?: () => void; onSelect?: never }
  | { /** Buttons: the page changes without a new address (reviews inside the product page). */ onSelect: (page: number) => void; hrefFor?: never; onNavigate?: never }
);

/** Figma's page numbers: "‹ Previous  1 2 3 … 42  Next ›". */
export function Pagination({ page, totalPages, label = "Pages", className, ...how }: Props) {
  if (totalPages <= 1) return null;
  const control = (to: number, content: ReactNode, look: string, extra: { "aria-label"?: string; "aria-current"?: "page" } = {}) =>
    how.hrefFor ? (
      <Link to={how.hrefFor(to)} onClick={how.onNavigate} className={cn(box, look)} {...extra}>
        {content}
      </Link>
    ) : (
      <button type="button" onClick={() => how.onSelect(to)} className={cn(box, look)} {...extra}>
        {content}
      </button>
    );
  const edge = (to: number, text: string, icon: "chevron-left" | "chevron-right", enabled: boolean) => {
    const content =
      icon === "chevron-left" ? (
        <>
          <Icon name={icon} size={16} />
          {text}
        </>
      ) : (
        <>
          {text}
          <Icon name={icon} size={16} />
        </>
      );
    return enabled ? (
      control(to, content, idle)
    ) : (
      <span aria-disabled="true" className={cn(box, "bg-bg-page text-text-muted inset-ring inset-ring-border-default")}>
        {content}
      </span>
    );
  };
  return (
    <nav aria-label={label} className={cn("flex justify-center", className)}>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        <li>{edge(page - 1, "Previous", "chevron-left", page > 1)}</li>
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden className={cn(box, "text-text-secondary inset-ring inset-ring-border-default")}>
              …
            </li>
          ) : (
            <li key={item}>
              {control(item, item, item === page ? "bg-bg-inverse text-text-inverse" : idle, {
                "aria-label": `Page ${item}`,
                "aria-current": item === page ? "page" : undefined
              })}
            </li>
          )
        )}
        <li>{edge(page + 1, "Next", "chevron-right", page < totalPages)}</li>
      </ul>
    </nav>
  );
}
