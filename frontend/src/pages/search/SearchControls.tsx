import * as Menu from "@radix-ui/react-dropdown-menu";
import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { SORTS, SORT_LABEL, pageItems, type Sort } from "./searchState";

/**
 * "Sort by: Featured ▾" (desktop) and "⌄ Sort: Featured" (phones, tablets): a menu of the six sorts. Radix does the
 * menu's keyboard work (arrows, Enter, Escape, focus back on the button).
 */
export function SortMenu({ sort, onChange, look }: { sort: Sort; onChange: (sort: Sort) => void; look: "desktop" | "toolbar" }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className={cn(
          "inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-bg-page px-4 text-text-primary inset-ring hover:bg-bg-subtle",
          look === "desktop" ? "inset-ring-border-default" : "inset-ring-border-strong"
        )}
      >
        {look === "toolbar" && <Icon name="chevron-down" size={18} />}
        <span className={look === "desktop" ? "type-body-s text-text-secondary" : "type-label-m"}>{look === "desktop" ? "Sort by:" : "Sort:"}</span>{" "}
        <span className="type-label-m">{SORT_LABEL[sort]}</span>
        {look === "desktop" && <Icon name="chevron-down" size={18} />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={look === "desktop" ? "end" : "start"}
          sideOffset={6}
          className="vd-menu z-50 min-w-56 rounded-lg bg-bg-page p-1.5 shadow-lg inset-ring inset-ring-border-default"
        >
          <Menu.RadioGroup value={sort} onValueChange={(v) => onChange(v as Sort)}>
            {SORTS.map((s) => (
              <Menu.RadioItem
                key={s}
                value={s}
                className="flex h-10 cursor-pointer select-none items-center justify-between gap-4 rounded-md px-3 type-body-s text-text-primary outline-none data-highlighted:bg-bg-muted data-[state=checked]:type-label-m"
              >
                {SORT_LABEL[s]}
                <Menu.ItemIndicator>
                  <Icon name="check" size={16} />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

const box = "inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-3 type-label-m";

/** Figma's page numbers: "‹ Previous  1 2 3 … 42  Next ›". Real links, so each page has its own address. */
export function Pagination({ page, totalPages, hrefFor, onNavigate }: { page: number; totalPages: number; hrefFor: (page: number) => string; onNavigate: () => void }) {
  if (totalPages <= 1) return null;
  const edge = (to: number, label: string, icon: "chevron-left" | "chevron-right", enabled: boolean) => {
    const content =
      icon === "chevron-left" ? (
        <>
          <Icon name={icon} size={16} />
          {label}
        </>
      ) : (
        <>
          {label}
          <Icon name={icon} size={16} />
        </>
      );
    return enabled ? (
      <Link to={hrefFor(to)} onClick={onNavigate} className={cn(box, "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle")}>
        {content}
      </Link>
    ) : (
      <span aria-disabled="true" className={cn(box, "bg-bg-page text-text-muted inset-ring inset-ring-border-default")}>
        {content}
      </span>
    );
  };
  return (
    <nav aria-label="Pages" className="flex justify-center">
      <ul className="flex flex-wrap items-center justify-center gap-2">
        <li>{edge(page - 1, "Previous", "chevron-left", page > 1)}</li>
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden className={cn(box, "text-text-secondary inset-ring inset-ring-border-default")}>
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                to={hrefFor(item)}
                onClick={onNavigate}
                aria-label={`Page ${item}`}
                aria-current={item === page ? "page" : undefined}
                className={cn(box, item === page ? "bg-bg-inverse text-text-inverse" : "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle")}
              >
                {item}
              </Link>
            </li>
          )
        )}
        <li>{edge(page + 1, "Next", "chevron-right", page < totalPages)}</li>
      </ul>
    </nav>
  );
}
