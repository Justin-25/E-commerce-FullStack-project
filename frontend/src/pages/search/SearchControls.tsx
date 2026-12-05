import { SortMenu as Menu } from "@/components/ui/SortMenu";
import { SORTS, SORT_LABEL, type Sort } from "./searchState";

const OPTIONS = SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }));

/** Search's sort button: the six sorts (Figma: "Sort by: Featured ▾" on desktop, "⌄ Sort: Featured" on phones/tablets). */
export function SortMenu({ sort, onChange, look }: { sort: Sort; onChange: (sort: Sort) => void; look: "desktop" | "toolbar" }) {
  return <Menu value={sort} options={OPTIONS} onChange={onChange} look={look} />;
}
