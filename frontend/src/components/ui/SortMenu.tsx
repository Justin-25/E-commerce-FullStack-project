import * as Menu from "@radix-ui/react-dropdown-menu";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { MenuChoices, type MenuChoice } from "./MenuChoices";

/**
 * "Sort by: Featured ▾" (desktop) and "⌄ Sort: Featured" (phones, tablets): a button that opens a menu of choices.
 * Radix does the menu's keyboard work (arrows, Enter, Escape, focus back on the button).
 */
export function SortMenu<V extends string>({ value, options, onChange, look }: { value: V; options: readonly MenuChoice<V>[]; onChange: (value: V) => void; look: "desktop" | "toolbar" }) {
  const current = options.find((o) => o.value === value)?.label ?? "";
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
        <span className="type-label-m">{current}</span>
        {look === "desktop" && <Icon name="chevron-down" size={18} />}
      </Menu.Trigger>
      <MenuChoices align={look === "desktop" ? "end" : "start"} value={value} options={options} onChange={onChange} />
    </Menu.Root>
  );
}
