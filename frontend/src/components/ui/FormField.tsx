import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type FormFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** Something on the right of the label row, e.g. a "Forgot password?" link (Figma: Label/S in violet). */
  action?: ReactNode;
  /** Help under the field. Replaced by the error while there is one. */
  helper?: ReactNode;
  /** The field's error message, shown inline under it (project rule: form errors stay next to their fields). */
  error?: string;
  leadingIcon?: IconName;
  /** Text inside the field on the left, e.g. "₱" in front of a price. */
  leading?: ReactNode;
  /** A control inside the field on the right, e.g. the show-password button. */
  trailing?: ReactNode;
  ref?: Ref<HTMLInputElement>;
};

/**
 * Figma "FormField": label row, a 48 px field (radius 10, 1 px border; 2 px navy when focused; 1.5 px red with an error)
 * and a helper or error row. The border is drawn inside (inset ring) so focusing doesn't move anything.
 */
export function FormField({ label, action, helper, error, leadingIcon, leading, trailing, className, id, ref, ...rest }: FormFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  const note = error ?? helper;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="type-label-s text-text-primary">
          {label}
        </label>
        {action}
      </div>
      <div
        className={cn(
          "flex h-12 items-center gap-2.5 rounded-[10px] px-3.5",
          error ? "inset-ring-[1.5px] inset-ring-border-danger" : "inset-ring inset-ring-border-strong",
          "focus-within:inset-ring-2 focus-within:inset-ring-border-focus",
          // One or the other: cn only joins names, so with both the stylesheet order would pick (white won). Read-only
          // fields (worked out, or set elsewhere) look like disabled ones: they can't be typed in either.
          rest.disabled || rest.readOnly ? "bg-bg-muted" : "bg-bg-page"
        )}
      >
        {leadingIcon && <Icon name={leadingIcon} size={18} className="text-icon-secondary" />}
        {leading && (
          <span aria-hidden className="type-body-m text-text-secondary">
            {leading}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted disabled:cursor-not-allowed"
          {...rest}
        />
        {trailing}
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
