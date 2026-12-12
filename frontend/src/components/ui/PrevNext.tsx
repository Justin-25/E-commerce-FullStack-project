import { cn } from "@/lib/cn";
import { ButtonLink } from "./Button";
import { buttonClass } from "./buttonStyles";

/** The API's lists have 50 pages at most (longer ones are searched or filtered instead), so Next stops there. */
const MAX_PAGE = 50;

/** "Previous" and "Next" under a list (links: each page has its own address). Nothing when it all fits on one page. */
export function PrevNext({ label, page, totalPages, href }: { label: string; page: number; totalPages: number; href: (page: number) => string }) {
  if (totalPages <= 1) return null;
  const edge = (to: number, text: string, icon: "chevron-left" | "chevron-right", on: boolean) =>
    on ? (
      <ButtonLink to={href(to)} variant="outline" size="s" icon={icon === "chevron-left" ? icon : undefined} trailingIcon={icon === "chevron-right" ? icon : undefined}>
        {text}
      </ButtonLink>
    ) : (
      <span aria-disabled="true" className={cn(buttonClass({ variant: "outline", size: "s" }), "pointer-events-none text-text-muted")}>
        {text}
      </span>
    );
  return (
    <nav aria-label={label} className="flex gap-2">
      {edge(page - 1, "Previous", "chevron-left", page > 1)}
      {edge(page + 1, "Next", "chevron-right", page < Math.min(totalPages, MAX_PAGE))}
    </nav>
  );
}
