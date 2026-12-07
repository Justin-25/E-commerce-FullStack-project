import { useId, useState, type ReactNode } from "react";
import { useCategories } from "@/catalog/useCategories";
import { Icon } from "@/components/icons/Icon";
import { Checkbox } from "@/components/ui/Checkbox";
import { Chip } from "@/components/ui/Chip";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import type { Facets } from "./searchApi";
import { PRICE_RANGES, SORTS, SORT_LABEL, change, nameFromSlug, priceLabel, sliderTop, toggleCategory, type CategoryLike, type SearchState } from "./searchState";

// The filters, used twice: the desktop panel (each change searches at once) and the phone/tablet sheet (changes a draft
// until "Show N results"). Both pass the state they show and what to do with a changed one.

export type FilterProps = { state: SearchState; onChange: (next: SearchState) => void; facets: Facets | undefined };

const count = new Intl.NumberFormat("en-PH");

/** Desktop: a titled group that folds (Figma's chevrons). The sheet's groups are always open. */
export function FilterGroup({ title, foldable, children }: { title: string; foldable: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 border-t border-border-default py-5">
      <h3 id={`${id}-title`} className="type-label-l text-text-primary lg:type-label-m">
        {foldable ? (
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between rounded-sm text-left">
            {title}
            <Icon name="chevron-down" size={18} className={cn("text-icon-primary transition-transform duration-200 ease-vendora", !open && "-rotate-90")} />
          </button>
        ) : (
          title
        )}
      </h3>
      <div id={id} hidden={!open} className="flex flex-col gap-3">
        {children}
      </div>
    </section>
  );
}

function ListLoading({ rows }: { rows: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5 w-40" />
      ))}
    </div>
  );
}

type Option = { slug: string; name: string; count: number | null; children: Option[] };

/** Figma "Category": a checkbox per category with its count; a ticked one shows its sub-categories under it. */
export function CategoryFilter({ state, onChange, facets }: FilterProps) {
  const tree = useCategories().data;
  if (!facets) return <ListLoading rows={5} />;
  const ticked = new Set(state.categories);
  const known = (tree ?? facets.categories) as CategoryLike[];
  // The API lists only categories with results. A ticked one stays listed even without any, so it can be unticked.
  const withTicked = (options: Option[], all: CategoryLike[]): Option[] => {
    const missing = all.filter((c) => ticked.has(c.slug) && !options.some((o) => o.slug === c.slug)).map((c) => ({ slug: c.slug, name: c.name, count: 0, children: [] }));
    return [...options, ...missing];
  };
  const tops = withTicked(facets.categories, known);
  const toggle = (slug: string) => onChange(change(state, { categories: toggleCategory(state.categories, slug, known) }));
  return (
    <ul className="flex flex-col gap-3">
      {tops.map((top) => {
        const node = known.find((c) => c.slug === top.slug);
        const children = withTicked(top.children, node?.children ?? []);
        const someChild = children.some((c) => ticked.has(c.slug));
        return (
          <li key={top.slug} className="flex flex-col gap-3">
            <Checkbox label={`${top.name} (${count.format(top.count ?? 0)})`} checked={ticked.has(top.slug)} indeterminate={!ticked.has(top.slug) && someChild} onChange={() => toggle(top.slug)} />
            {(ticked.has(top.slug) || someChild) && children.length > 0 && (
              <ul aria-label={`${top.name} sub-categories`} className="flex flex-col gap-3 pl-7">
                {children.map((c) => (
                  <li key={c.slug}>
                    <Checkbox label={`${c.name} (${count.format(c.count ?? 0)})`} checked={ticked.has(c.slug)} onChange={() => toggle(c.slug)} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const VISIBLE_STORES = 4;

/** Figma "Seller": the stores with the most results, "+ Show N more" for the rest the API sent (up to 10). */
export function SellerFilter({ state, onChange, facets }: FilterProps) {
  const [all, setAll] = useState(false);
  const id = useId();
  if (!facets) return <ListLoading rows={4} />;
  const items = facets.stores.items;
  const ticked = new Set(state.stores);
  // The API always sends the ticked sellers with their real names; one it doesn't know (a closed store, an edited link)
  // still shows, named from its slug, so it can be unticked.
  const missing = state.stores.filter((s) => !items.some((i) => i.slug === s)).map((slug) => ({ slug, name: nameFromSlug(slug), count: null as number | null }));
  const shown = [...items.filter((s, i) => all || i < VISIBLE_STORES || ticked.has(s.slug)), ...missing];
  const hidden = items.length - items.filter((s, i) => i < VISIBLE_STORES || ticked.has(s.slug)).length;
  const toggle = (slug: string) => onChange(change(state, { stores: ticked.has(slug) ? state.stores.filter((s) => s !== slug) : [...state.stores, slug] }));
  if (!shown.length) return <p className="type-body-s text-text-secondary">No sellers for these results.</p>;
  return (
    <>
      <ul id={id} className="flex flex-col gap-3">
        {shown.map((s) => (
          <li key={s.slug}>
            <Checkbox label={s.count === null ? s.name : `${s.name} (${count.format(s.count)})`} checked={ticked.has(s.slug)} onChange={() => toggle(s.slug)} />
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)} className="self-start rounded-sm type-label-s text-text-primary hover:underline">
          {all ? "− Show fewer" : `+ Show ${hidden} more`}
        </button>
      )}
    </>
  );
}

const step = 100;
const digits = (text: string) => text.replace(/\D/g, "").slice(0, 7);
const grouped = (text: string) => (text ? count.format(Number(text)) : "");

/** Desktop "Price": ₱ min and max boxes, the slider, and the quick ranges. Searches when a box is left or Enter, or a handle is let go. */
export function PriceFilter({ state, onChange, facets }: FilterProps) {
  const top = sliderTop(facets?.price.maxCentavos ?? null);
  const [text, setText] = useState<[string, string]>([state.min?.toString() ?? "", state.max?.toString() ?? ""]);
  const asNumber = (t: string) => (t ? Number(t) : null);
  const apply = ([lo, hi]: [number | null, number | null]) => {
    let [min, max] = [lo || null, hi];
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    if (min !== state.min || max !== state.max) onChange(change(state, { min, max }));
  };
  const slider: [number, number] = [Math.min(asNumber(text[0]) ?? 0, top), Math.min(asNumber(text[1]) ?? top, top)];
  const box = (i: 0 | 1, label: string) => (
    <label className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-bg-page px-3 inset-ring inset-ring-border-default focus-within:inset-ring-2 focus-within:inset-ring-border-focus">
      <span aria-hidden className="type-body-s text-text-muted">
        ₱
      </span>
      <span className="sr-only">{label}</span>
      <input
        inputMode="numeric"
        autoComplete="off"
        value={grouped(text[i])}
        placeholder={i === 0 ? "0" : count.format(top)}
        onChange={(e) => setText(i === 0 ? [digits(e.target.value), text[1]] : [text[0], digits(e.target.value)])}
        onBlur={() => apply([asNumber(text[0]), asNumber(text[1])])}
        className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted"
      />
    </label>
  );
  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          apply([asNumber(text[0]), asNumber(text[1])]);
        }}
      >
        {box(0, "Minimum price, in pesos")}
        {box(1, "Maximum price, in pesos")}
        {/* Enter in either box searches; this hidden button lets the form submit. */}
        <button type="submit" hidden tabIndex={-1} />
      </form>
      {facets?.price.maxCentavos != null && (
        <RangeSlider
          min={0}
          max={top}
          step={step}
          value={slider}
          labels={["Minimum price", "Maximum price"]}
          valueText={(v) => peso(v * 100)}
          onValueChange={([lo, hi]) => setText([lo === 0 ? "" : String(lo), hi >= top ? "" : String(hi)])}
          onValueCommit={([lo, hi]) => apply([lo === 0 ? null : lo, hi >= top ? null : hi])}
        />
      )}
      <PriceChips state={state} onChange={onChange} ranges={3} stacked />
    </>
  );
}

/** Figma's quick price ranges: "Under ₱1,000", "₱1,000–₱2,500", "Under ₱7,500" (and "₱7,500+" in the sheet). */
export function PriceChips({ state, onChange, ranges = 4, stacked = false }: Omit<FilterProps, "facets"> & { ranges?: number; stacked?: boolean }) {
  return (
    <div className={cn("flex gap-2", stacked ? "flex-col items-start" : "flex-wrap")}>
      {PRICE_RANGES.slice(0, ranges).map((r) => {
        const on = state.min === r.min && state.max === r.max;
        return (
          <Chip key={`${r.min}-${r.max}`} selected={on} onClick={() => onChange(change(state, on ? { min: null, max: null } : r))}>
            {priceLabel(r.min, r.max)}
          </Chip>
        );
      })}
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span aria-hidden className="flex gap-px">
      {[0, 1, 2, 3, 4].map((i) => (
        <Icon key={i} name={i < n ? "star-filled" : "star"} size={16} className={i < n ? "text-icon-rating" : "text-border-strong"} />
      ))}
    </span>
  );
}

/** Desktop "Customer rating": ★★★★☆ & up, ★★★☆☆ & up (radio buttons; the chip above the results removes it). */
export function RatingFilter({ state, onChange }: Omit<FilterProps, "facets">) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Customer rating" className="flex flex-col gap-3">
      {[4, 3].map((n) => (
        <label key={n} className="flex cursor-pointer items-center gap-2.5 type-body-s text-text-primary">
          <input
            type="radio"
            name={name}
            checked={state.rating === n}
            onChange={() => onChange(change(state, { rating: n }))}
            className="size-5 shrink-0 cursor-pointer appearance-none rounded-full bg-bg-page inset-ring inset-ring-border-strong checked:inset-ring-6 checked:inset-ring-bg-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
          />
          <Stars n={n} />
          <span aria-hidden>&amp; up</span>
          <span className="sr-only">{n} stars &amp; up</span>
        </label>
      ))}
    </div>
  );
}

/** The sheet's "Customer rating": two chips. */
export function RatingChips({ state, onChange }: Omit<FilterProps, "facets">) {
  return (
    <div className="flex flex-wrap gap-2">
      {[4, 3].map((n) => (
        <Chip key={n} selected={state.rating === n} onClick={() => onChange(change(state, { rating: state.rating === n ? null : n }))}>
          {n}★ &amp; up
        </Chip>
      ))}
    </div>
  );
}

/** "Delivery": Free delivery (Figma's "Get it by tomorrow" is left out: delivery dates aren't promised, decided in M4). */
export function DeliveryFilter({ state, onChange }: Omit<FilterProps, "facets">) {
  return <Checkbox label="Free delivery" checked={state.freeDelivery} onChange={() => onChange(change(state, { freeDelivery: !state.freeDelivery }))} />;
}

/** The sheet's "Sort by": all six sorts as chips (Figma shows four; the header's Best sellers link needs a fifth). */
export function SortChips({ state, onChange }: Omit<FilterProps, "facets">) {
  return (
    <div className="flex flex-wrap gap-2">
      {SORTS.map((s) => (
        <Chip key={s} selected={state.sort === s} icon={state.sort === s ? "check" : undefined} onClick={() => onChange(change(state, { sort: s }))}>
          {SORT_LABEL[s]}
        </Chip>
      ))}
    </div>
  );
}
