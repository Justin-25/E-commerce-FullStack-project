import * as Menu from "@radix-ui/react-dropdown-menu";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

/**
 * "Sort by: Featured ▾" (desktop) and "⌄ Sort: Featured" (phones, tablets): a button that opens a menu of choices.
 * Radix does the menu's keyboard work (arrows, Enter, Escape, focus back on the button).
 */
export function SortMenu<V extends string>({ value, options, onChange, look }: { value: V; options: { value: V; label: string }[]; onChange: (value: V) => void; look: "desktop" | "toolbar" }) {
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
      <Menu.Portal>
        <Menu.Content
          align={look === "desktop" ? "end" : "start"}
          sideOffset={6}
          className="vd-menu z-50 min-w-56 rounded-lg bg-bg-page p-1.5 shadow-lg inset-ring inset-ring-border-default"
        >
          <Menu.RadioGroup value={value} onValueChange={(v) => onChange(v as V)}>
            {options.map((o) => (
              <Menu.RadioItem
                key={o.value}
                value={o.value}
                className="flex h-10 cursor-pointer select-none items-center justify-between gap-4 rounded-md px-3 type-body-s text-text-primary outline-none data-highlighted:bg-bg-muted data-[state=checked]:type-label-m"
              >
                {o.label}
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
