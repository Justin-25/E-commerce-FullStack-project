import * as Menu from "@radix-ui/react-dropdown-menu";
import { Icon } from "@/components/icons/Icon";
import { buttonClass } from "./buttonStyles";
import { MenuChoices, type MenuChoice } from "./MenuChoices";

/** Figma's filter button ("All areas ▾"): a menu of choices; the button shows the current one. `label` names the filter. */
export function FilterMenu<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly MenuChoice<V>[]; onChange: (value: V) => void }) {
  const current = options.find((o) => o.value === value)?.label ?? options[0]?.label ?? "";
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={buttonClass({ variant: "outline", size: "s" })}>
        <span className="sr-only">{label}: </span>
        <span className="max-w-48 truncate">{current}</span>
        <Icon name="chevron-down" size={16} />
      </Menu.Trigger>
      <MenuChoices align="start" value={value} options={options} onChange={onChange} />
    </Menu.Root>
  );
}
