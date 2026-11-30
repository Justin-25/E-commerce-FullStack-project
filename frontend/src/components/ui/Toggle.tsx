import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type ToggleProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Needed unless the toggle points at its visible title with aria-labelledby. */
  label?: string;
};

/** Figma "Toggle": 40 × 24 switch, navy when on. A button with role="switch", so Space and Enter work. */
export function Toggle({ checked, onCheckedChange, label, className, ...rest }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 rounded-full disabled:opacity-50",
        checked ? "bg-bg-inverse" : "bg-bg-muted inset-ring inset-ring-border-strong",
        className
      )}
      {...rest}
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-0.5 top-0.5 size-5 rounded-full bg-bg-page shadow-sm transition-transform duration-200 ease-vendora",
          checked && "translate-x-4"
        )}
      />
    </button>
  );
}
