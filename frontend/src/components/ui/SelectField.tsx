import { useId, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  helper?: ReactNode;
  /** Shown inline under the field (project rule: form errors stay next to their fields). */
  error?: string;
  leadingIcon?: IconName;
  ref?: Ref<HTMLSelectElement>;
};

/**
 * A FormField with a list to choose from (Figma draws it as a FormField with ▾). A real <select> underneath, so phones
 * open their own picker and keyboards and screen readers work as usual; only its look is ours.
 */
export function SelectField({ label, helper, error, leadingIcon, className, id, ref, children, ...rest }: SelectFieldProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const noteId = `${selectId}-note`;
  const note = error ?? helper;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={selectId} className="type-label-s text-text-primary">
        {label}
      </label>
      <div
        className={cn(
          "relative flex h-12 items-center rounded-[10px]",
          error ? "inset-ring-[1.5px] inset-ring-border-danger" : "inset-ring inset-ring-border-strong",
          "focus-within:inset-ring-2 focus-within:inset-ring-border-focus",
          rest.disabled ? "bg-bg-muted" : "bg-bg-page"
        )}
      >
        {leadingIcon && <Icon name={leadingIcon} size={18} className="pointer-events-none absolute left-3.5 text-icon-secondary" />}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={cn(
            "h-full w-full min-w-0 cursor-pointer appearance-none bg-transparent pr-10 type-body-m text-text-primary outline-none disabled:cursor-not-allowed",
            leadingIcon ? "pl-10.5" : "pl-3.5"
          )}
          {...rest}
        >
          {children}
        </select>
        <Icon name="chevron-down" size={18} className="pointer-events-none absolute right-3.5 text-icon-secondary" />
      </div>
      {note && (
        <p id={noteId} className={cn("flex items-center gap-1.5 type-body-xs", error ? "text-text-danger" : "text-text-secondary")}>
          {error && <Icon name="circle-x" size={14} />}
          {note}
        </p>
      )}
    </div>
  );
}
