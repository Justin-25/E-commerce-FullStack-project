import type { ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** On/off filters announce their state (aria-pressed). Leave undefined for a chip that just runs an action. */
  selected?: boolean;
  /** The violet "Ask AI" style. */
  ai?: boolean;
  icon?: IconName;
};

/** Figma "Chip": Default, Selected, AI (36 tall, round, Label/M). */
export function Chip({ selected, ai, icon, className, children, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 type-label-m",
        "transition-transform duration-150 ease-vendora active:translate-y-px disabled:opacity-50",
        selected
          ? "bg-bg-inverse text-text-inverse"
          : ai
            ? "bg-bg-ai-subtle text-text-ai inset-ring inset-ring-border-ai hover:bg-bg-ai-muted"
            : "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle",
        className
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}
