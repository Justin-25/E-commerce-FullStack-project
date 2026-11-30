import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type Props = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** What the quantity is for, e.g. "Quantity of AuraSound Pro" (screen readers). */
  label?: string;
  disabled?: boolean;
  className?: string;
};

/** Figma "QuantityStepper": − value + in a 36 px tall box. */
export function QuantityStepper({ value, onChange, min = 1, max = 99, label = "Quantity", disabled, className }: Props) {
  const btn = "flex size-9 items-center justify-center text-icon-primary hover:bg-bg-subtle disabled:text-icon-secondary disabled:opacity-50";
  return (
    <div role="group" aria-label={label} className={cn("inline-flex h-9 w-fit items-center overflow-hidden rounded-md inset-ring inset-ring-border-strong", className)}>
      <button type="button" className={btn} aria-label="Decrease quantity" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Icon name="minus" size={16} />
      </button>
      <output aria-live="polite" className="w-10 text-center type-label-m text-text-primary">
        {value}
      </output>
      <button type="button" className={btn} aria-label="Increase quantity" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}
