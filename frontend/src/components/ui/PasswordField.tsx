import { useState, type ComponentProps } from "react";
import { Icon } from "@/components/icons/Icon";
import { FormField } from "./FormField";

/**
 * Figma's password field: a FormField with the lock icon and an eye button on the right ("eye-off" while the
 * password is hidden). Showing it helps people check what they typed, especially on phones.
 */
export function PasswordField(props: Omit<ComponentProps<typeof FormField>, "type" | "trailing" | "leadingIcon">) {
  const [shown, setShown] = useState(false);
  return (
    <FormField
      {...props}
      type={shown ? "text" : "password"}
      leadingIcon="lock"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="-mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-icon-secondary hover:bg-bg-muted"
        >
          <Icon name={shown ? "eye" : "eye-off"} size={18} />
        </button>
      }
    />
  );
}
