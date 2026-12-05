import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { CategoryFilter, DeliveryFilter, FilterGroup, PriceChips, RatingChips, SellerFilter, SortChips } from "./Filters";
import { useSearch } from "./searchApi";
import { withoutFilters, type SearchState } from "./searchState";

const count = new Intl.NumberFormat("en-PH");

/**
 * Phones and tablets: "Filters · 6" opens Figma's bottom sheet (Sort by, Price, Customer rating, Delivery, plus
 * Category and Seller, which the phone design was missing). Choices change a draft, and the button counts the results
 * the draft would give (the same cached search the page then shows). Nothing changes until "Show N results".
 */
export function FiltersSheet({ state, active, onApply }: { state: SearchState; active: number; onApply: (next: SearchState) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(state);
  const result = useSearch(draft, 1, open);
  const total = result.data?.totalItems;
  const label = total === undefined ? "Show results" : total === 0 ? "No products match" : `Show ${count.format(total)} ${total === 1 ? "result" : "results"}`;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(state);
        setOpen(next);
      }}
    >
      <Dialog.Trigger asChild>
        <Button variant="outline" icon="filter">
          {active > 0 ? `Filters · ${active}` : "Filters"}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="vd-overlay fixed inset-0 z-50 bg-bg-inverse/55" />
        <Dialog.Content
          aria-describedby={undefined}
          className="vd-modal fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-160 flex-col rounded-t-2xl bg-bg-page shadow-xl outline-none"
        >
          <span aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-border-default" />
          <div className="flex items-center gap-2 px-4 pb-1 pt-3">
            <Dialog.Title className="flex-1 type-heading-h2 text-text-primary">Filters</Dialog.Title>
            <button type="button" onClick={() => setDraft(withoutFilters(draft))} className="rounded-sm px-2 py-1 type-label-m text-text-secondary hover:underline">
              Clear all
            </button>
            <Dialog.Close className="flex size-10 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted" aria-label="Close filters">
              <Icon name="x" size={22} />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 [&>section:first-child]:border-t-0">
            <FilterGroup title="Sort by" foldable={false}>
              <SortChips state={draft} onChange={setDraft} />
            </FilterGroup>
            <FilterGroup title="Category" foldable={false}>
              <CategoryFilter state={draft} onChange={setDraft} facets={result.data?.facets} />
            </FilterGroup>
            <FilterGroup title="Price" foldable={false}>
              <PriceChips state={draft} onChange={setDraft} />
            </FilterGroup>
            <FilterGroup title="Customer rating" foldable={false}>
              <RatingChips state={draft} onChange={setDraft} />
            </FilterGroup>
            <FilterGroup title="Seller" foldable={false}>
              <SellerFilter state={draft} onChange={setDraft} facets={result.data?.facets} />
            </FilterGroup>
            <FilterGroup title="Delivery" foldable={false}>
              <DeliveryFilter state={draft} onChange={setDraft} />
            </FilterGroup>
          </div>
          <div className="border-t border-border-default px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            <Button
              size="l"
              fullWidth
              aria-disabled={total === 0 || undefined}
              onClick={() => {
                if (total === 0) return;
                onApply(draft);
                setOpen(false);
              }}
            >
              {label}
            </Button>
            <p role="status" className="sr-only">
              {total === undefined ? "" : label}
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
