import { Fragment, useId, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

const LENGTH = 6;

type OtpInputProps = {
  value: string;
  onChange: (digits: string) => void;
  /** Read by screen readers (the design shows no label above the boxes). */
  label: string;
  error?: string;
  autoFocus?: boolean;
  disabled?: boolean;
};

/**
 * Figma "OTPInput": six 52×60 boxes (radius 12, Price/L) with a dash after the third. Typed digits get the strong
 * border, the box being typed into a 2 px focus border with a caret, and an error a red 1.5 px border on all six.
 *
 * One real <input> lies invisibly over the boxes, so a code can be pasted ("123 456" works too), filled in by the phone
 * from the email (autocomplete="one-time-code"), and read as one field by screen readers; the boxes only draw it.
 */
export function OtpInput({ value, onChange, label, error, autoFocus, disabled }: OtpInputProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const [focused, setFocused] = useState(false);
  const active = focused ? Math.min(value.length, LENGTH - 1) : -1;
  return (
    // Its own width: the boxes share it, so in a parent that doesn't stretch its children they would collapse to nothing.
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative flex items-center gap-2 lg:gap-2.5">
        {Array.from({ length: LENGTH }, (_, i) => (
          <Fragment key={i}>
            {i === LENGTH / 2 && (
              <span aria-hidden className="type-heading-h4 text-text-muted">
                –
              </span>
            )}
            <span
              aria-hidden
              className={cn(
                "flex aspect-[52/60] min-w-0 max-w-13 flex-1 items-center justify-center rounded-lg bg-bg-page type-price-l text-text-primary",
                error
                  ? "inset-ring-[1.5px] inset-ring-border-danger"
                  : i === active
                    ? "inset-ring-2 inset-ring-border-focus"
                    : value[i]
                      ? "inset-ring inset-ring-border-strong"
                      : "inset-ring inset-ring-border-default",
                disabled && "bg-bg-muted"
              )}
            >
              {value[i] ?? (i === active ? <span className="h-7 w-px bg-text-primary" /> : null)}
            </span>
          </Fragment>
        ))}
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, LENGTH))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={LENGTH + 2}
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? noteId : undefined}
          // Covers the boxes: a tap anywhere focuses it. Its own text and caret are invisible (16 px: no zoom on iPhone).
          className="absolute inset-0 size-full cursor-text bg-transparent type-body-m text-transparent caret-transparent outline-none selection:bg-transparent disabled:cursor-not-allowed"
        />
      </div>
      {error && (
        <p id={noteId} className="flex items-center gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} />
          {error}
        </p>
      )}
    </div>
  );
}
