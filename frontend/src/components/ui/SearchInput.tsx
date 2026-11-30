import type { InputHTMLAttributes, Ref } from "react";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & {
  /** Screen-reader name (the field has no visible label, like in Figma). */
  label: string;
  /** Figma "Input" is 44 tall; the dashboard top bars use it at 40. */
  size?: "m" | "s";
  ref?: Ref<HTMLInputElement>;
};

/** Figma "Input" (search): magnifier + text, radius 8, 1 px border (2 px navy when focused). */
export function SearchInput({ label, size = "m", className, ref, ...rest }: Props) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md bg-bg-page px-3 inset-ring inset-ring-border-strong focus-within:inset-ring-2 focus-within:inset-ring-border-focus",
        size === "m" ? "h-11" : "h-10",
        className
      )}
    >
      <Icon name="search" size={18} className="text-icon-secondary" />
      <input ref={ref} type="search" aria-label={label} className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted" {...rest} />
    </div>
  );
}
