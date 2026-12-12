import type { FormEvent } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/cn";

/** The search beside an Admin list's tabs (Figma: 280 wide; 304 here, so "Search order number or email" fits). Enter searches; emptying the box shows the whole list again. */
export function ListSearch({ label, q, onSearch, className }: { label: string; q: string; onSearch: (q: string) => void; className?: string }) {
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSearch(String(new FormData(e.currentTarget).get("q") ?? "").trim());
  };
  // Keyed by the search, so Back (another search in the address) shows that search in the box.
  return (
    <form key={q} role="search" aria-label={label} onSubmit={onSubmit} className={cn("lg:w-76 lg:shrink-0 lg:pb-1", className)}>
      <SearchInput
        name="q"
        size="s"
        label={label}
        placeholder={label}
        defaultValue={q}
        maxLength={100}
        enterKeyHint="search"
        onChange={(e) => {
          if (e.currentTarget.value === "" && q) onSearch("");
        }}
      />
    </form>
  );
}
