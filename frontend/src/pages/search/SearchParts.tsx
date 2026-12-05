import { Link } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { Icon } from "@/components/icons/Icon";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import type { ActiveFilter } from "./searchState";

const count = new Intl.NumberFormat("en-PH");

/** Desktop: "Home › Search › “holiday gifts”". */
export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="max-lg:hidden">
      <ol className="flex flex-wrap items-center gap-2 type-body-s">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && <Icon name="chevron-right" size={14} className="text-icon-secondary" />}
            {item.to ? (
              <Link to={item.to} className="rounded-sm text-text-secondary hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="type-label-m text-text-primary">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Figma's Vendora AI band above the results: desktop with three idea chips, tablets a single line, phones a line and
 * chips that scroll. Every part opens Vendora AI (until F5 builds it, the "on its way" message).
 */
export function SearchAiBand({ total }: { total: number }) {
  const assistant = useAssistant();
  const ask = () => assistant.open();
  const results = `${count.format(total)} ${total === 1 ? "result" : "results"}`;
  return (
    <section aria-label="Vendora AI" className="rounded-xl bg-bg-ai-subtle inset-ring inset-ring-border-ai">
      {/* Desktop */}
      <div className="hidden items-center gap-4 px-5 py-4 lg:flex">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-ai text-text-inverse">
          <Icon name="sparkles" size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="type-label-m text-text-primary">Shopping for someone? Let Vendora AI narrow it down.</p>
          <p className="type-body-xs text-text-secondary">Tell me who it&apos;s for and your budget — I&apos;ll pick from these {results}.</p>
        </div>
        <div className="flex shrink-0 gap-3">
          {["For a runner", "For a coffee lover", "Under ₱2,500"].map((idea) => (
            <Chip key={idea} ai icon="sparkles" onClick={ask}>
              {idea}
            </Chip>
          ))}
        </div>
      </div>
      {/* Tablets: the whole band opens it. */}
      <button type="button" onClick={ask} className="hidden w-full items-start gap-3 rounded-xl px-5 py-4 text-left md:max-lg:flex">
        <Icon name="sparkles" size={20} className="mt-0.5 shrink-0 text-icon-ai" />
        <span className="flex flex-col gap-0.5">
          <span className="type-label-m text-text-ai">Shopping for someone?</span>
          <span className="type-body-s text-text-primary">Tell Vendora AI who it&apos;s for and your budget — it will narrow these {results}.</span>
        </span>
      </button>
      {/* Phones */}
      <div className="flex flex-col gap-3 py-4 md:hidden">
        <p className="flex items-center gap-2 px-4 type-label-m text-text-primary">
          <Icon name="sparkles" size={18} className="shrink-0 text-icon-ai" />
          Shopping for someone? Ask AI to narrow it down.
        </p>
        <ul className="flex gap-2 overflow-x-auto px-4">
          {["For a runner", "Coffee lover", "Under ₱2,500"].map((idea) => (
            <li key={idea}>
              <Chip ai onClick={ask}>
                {idea}
              </Chip>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The chosen filters as dark chips above the results; pressing one removes it (Figma: "✓ Under ₱7,500"). */
export function ActiveChips({ chips, onRemove, onClear, className, scroll }: { chips: ActiveFilter[]; onRemove: (chip: ActiveFilter) => void; onClear?: () => void; className?: string; scroll?: boolean }) {
  if (!chips.length) return null;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <ul aria-label="Filters on" className={cn("flex min-w-0 gap-2", scroll ? "-mx-4 overflow-x-auto px-4 md:-mx-6 md:px-6" : "flex-wrap")}>
        {chips.map((c) => (
          <li key={c.key}>
            <Chip selected icon="check" aria-pressed={undefined} aria-label={`Remove filter: ${c.label}`} title="Remove this filter" onClick={() => onRemove(c)}>
              {c.label}
            </Chip>
          </li>
        ))}
      </ul>
      {onClear && (
        <button type="button" onClick={onClear} className="shrink-0 rounded-sm px-1 type-label-s text-text-secondary hover:underline">
          Clear all
        </button>
      )}
    </div>
  );
}

/** Not in Figma (approved 2026-12-05): the API found nothing exact and shows similar spellings instead. */
export function SimilarNote({ q }: { q: string }) {
  return (
    <p className="flex items-start gap-2 type-body-s text-text-secondary">
      <Icon name="info" size={18} className="mt-px shrink-0 text-icon-secondary" />
      <span>
        No exact matches for “{q}”. Showing similar results.
      </span>
    </p>
  );
}

/** Figma "No Results — Mobile" (also used on desktop): what to try, and Vendora AI. */
export function NoResults({ q, headingLevel, onClearFilters }: { q: string; headingLevel: 1 | 2; onClearFilters?: () => void }) {
  const assistant = useAssistant();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-5 px-2 py-8 text-center lg:py-12">
      <span aria-hidden className="flex size-18 items-center justify-center rounded-full bg-bg-muted text-icon-secondary">
        <Icon name="search" size={32} />
      </span>
      <Heading className="type-heading-h3 text-text-primary lg:type-heading-h2">{q ? `No results for “${q}”` : "No products match these filters"}</Heading>
      <ul className="flex flex-col gap-1 type-body-m text-text-secondary">
        {onClearFilters && (
          <li>
            • Remove a filter, or{" "}
            <button type="button" onClick={onClearFilters} className="rounded-sm type-label-l text-text-primary underline">
              clear all filters
            </button>
          </li>
        )}
        {q && <li>• Check the spelling</li>}
        {q && <li>• Use fewer or more general words</li>}
        <li>
          •{" "}
          <Link to="/search" className="rounded-sm text-text-primary underline">
            Browse all products
          </Link>
        </li>
      </ul>
      <div className="flex w-full flex-col items-start gap-3 rounded-xl bg-bg-ai-subtle p-5 text-left inset-ring inset-ring-border-ai">
        <p className="flex items-center gap-2 type-label-m text-text-ai">
          <Icon name="sparkles" size={18} />
          Vendora AI can look for close matches
        </p>
        <Chip ai onClick={() => assistant.open()}>
          Find close matches
        </Chip>
      </div>
    </div>
  );
}

/** Grey cards while the first results load (no shimmer: CLAUDE.md's motion rules). */
export function LoadingGrid() {
  return (
    <div aria-busy="true" className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-4 md:gap-y-8 lg:grid-cols-4">
      <span className="sr-only">Loading results…</span>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className={cn("flex flex-col gap-3", i >= 6 && "max-lg:hidden")}>
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}
