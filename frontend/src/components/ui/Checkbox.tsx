import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  /** Helper text under the label (Figma keeps labels short and puts the rest here). */
  description?: ReactNode;
};

/** Figma "Checkbox": a 20 px box (navy with a check when on) and a Body/S label. A real checkbox underneath. */
export function Checkbox({ label, description, className, id, ...rest }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const descId = description ? `${inputId}-desc` : undefined;
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <span className="relative mt-px flex size-5 shrink-0">
        <input id={inputId} type="checkbox" aria-describedby={descId} className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-sm opacity-0" {...rest} />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none flex size-5 items-center justify-center rounded-sm bg-bg-page text-icon-inverse inset-ring inset-ring-border-strong",
            "peer-checked:bg-bg-inverse peer-checked:inset-ring-0 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-border-focus",
            "peer-disabled:opacity-50"
          )}
        >
          <Icon name="check" size={14} />
        </span>
      </span>
      <span className="flex flex-col gap-0.5">
        <label htmlFor={inputId} className="cursor-pointer type-body-s text-text-primary">
          {label}
        </label>
        {description && (
          <span id={descId} className="type-body-xs text-text-secondary">
            {description}
          </span>
        )}
      </span>
    </div>
  );
}
