import { useId, type ReactNode, type Ref, type TextareaHTMLAttributes } from "react";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

type TextAreaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  helper?: ReactNode;
  /** Shown inline under the field (project rule: form errors stay next to their fields). */
  error?: string;
  ref?: Ref<HTMLTextAreaElement>;
};

/** A FormField for a few lines of text ("Tell us more"): the same label, border, focus and error look, two lines tall. */
export function TextAreaField({ label, helper, error, className, id, ref, rows = 2, ...rest }: TextAreaFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const noteId = `${fieldId}-note`;
  const note = error ?? helper;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={fieldId} className="type-label-s text-text-primary">
        {label}
      </label>
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cn(
          "min-h-12 w-full resize-y rounded-[10px] bg-bg-page px-3.5 py-3 type-body-m text-text-primary outline-none placeholder:text-text-muted disabled:cursor-not-allowed disabled:resize-none disabled:bg-bg-muted",
          error ? "inset-ring-[1.5px] inset-ring-border-danger" : "inset-ring inset-ring-border-strong",
          "focus:inset-ring-2 focus:inset-ring-border-focus"
        )}
        {...rest}
      />
      {note && (
        <p id={noteId} className={cn("flex items-center gap-1.5 type-body-xs", error ? "text-text-danger" : "text-text-secondary")}>
          {error && <Icon name="circle-x" size={14} />}
          {note}
        </p>
      )}
    </div>
  );
}
