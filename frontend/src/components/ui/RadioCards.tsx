import { useId, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

export type RadioCardOption<V extends string> = {
  value: V;
  title: ReactNode;
  description?: ReactNode;
  /** Right side, e.g. "Free" or "₱120". */
  meta?: ReactNode;
  icon?: IconName;
  disabled?: boolean;
};

type Props<V extends string> = {
  /** The question, e.g. "Payment method" (visible unless `hideLegend`). */
  legend: string;
  hideLegend?: boolean;
  name?: string;
  value: V | null;
  onChange: (value: V) => void;
  options: RadioCardOption<V>[];
  /** Shown inline under the cards (project rule: form errors stay next to their fields). */
  error?: string;
  className?: string;
};

/**
 * Figma "RadioCard" as a group: real radio buttons (arrow keys move between them), each drawn as a card. Default has a
 * 1 px border; Selected a light fill, 2 px navy border and a thick navy ring in the radio; Disabled is greyed.
 */
export function RadioCards<V extends string>({ legend, hideLegend, name, value, onChange, options, error, className }: Props<V>) {
  const autoName = useId();
  const group = name ?? autoName;
  const errorId = `${autoName}-error`;
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className={cn("flex flex-col gap-3", className)}>
      <legend className={cn(hideLegend ? "sr-only" : "mb-3 type-label-m text-text-primary")}>{legend}</legend>
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <label
            key={o.value}
            className={cn(
              "flex items-center gap-3.5 rounded-lg p-4",
              o.disabled
                ? "cursor-not-allowed bg-bg-muted inset-ring inset-ring-border-default"
                : checked
                  ? "cursor-pointer bg-bg-subtle inset-ring-2 inset-ring-border-focus"
                  : "cursor-pointer bg-bg-page inset-ring inset-ring-border-default hover:bg-bg-subtle",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-border-focus"
            )}
          >
            <input
              type="radio"
              name={group}
              value={o.value}
              checked={checked}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className={cn(
                "m-0 size-5 shrink-0 cursor-[inherit] appearance-none rounded-full bg-bg-page outline-none",
                checked ? "inset-ring-[6px] inset-ring-border-focus" : "inset-ring-[1.5px] inset-ring-border-strong"
              )}
            />
            {o.icon && (
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-md", checked ? "bg-bg-page" : "bg-bg-muted")}>
                <Icon name={o.icon} size={20} className={o.disabled ? "text-icon-secondary" : "text-icon-primary"} />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={cn("type-label-m", o.disabled ? "text-text-muted" : "text-text-primary")}>{o.title}</span>
              {o.description && <span className={cn("type-body-xs", o.disabled ? "text-text-muted" : "text-text-secondary")}>{o.description}</span>}
            </span>
            {o.meta && <span className={cn("type-label-m", o.disabled ? "text-text-muted" : "text-text-primary")}>{o.meta}</span>}
          </label>
        );
      })}
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} />
          {error}
        </p>
      )}
    </fieldset>
  );
}
