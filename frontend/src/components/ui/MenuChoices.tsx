import * as Menu from "@radix-ui/react-dropdown-menu";
import { Icon } from "@/components/icons/Icon";

export type MenuChoice<V extends string> = { value: V; label: string };

/** The choices of a menu button (SortMenu, FilterMenu): one is current, with a check. Goes inside a Radix Menu.Root. */
export function MenuChoices<V extends string>({ value, options, onChange, align }: { value: V; options: readonly MenuChoice<V>[]; onChange: (value: V) => void; align: "start" | "end" }) {
  return (
    <Menu.Portal>
      <Menu.Content
        align={align}
        sideOffset={6}
        collisionPadding={8}
        className="vd-menu z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto rounded-lg bg-bg-page p-1.5 shadow-lg inset-ring inset-ring-border-default"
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
  );
}
