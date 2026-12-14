import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { Button } from "./Button";
import type { ButtonVariant } from "./buttonStyles";

export type ModalTone = "default" | "danger" | "success" | "ai";

const TONE: Record<ModalTone, { wrap: string; icon: IconName; color: string; confirm: "secondary" | "danger" | "primary" | "ai" }> = {
  default: { wrap: "bg-bg-muted", icon: "info", color: "text-icon-primary", confirm: "secondary" },
  danger: { wrap: "bg-bg-danger-subtle", icon: "alert-triangle", color: "text-icon-danger", confirm: "danger" },
  success: { wrap: "bg-bg-success-subtle", icon: "circle-check", color: "text-icon-success", confirm: "secondary" },
  ai: { wrap: "bg-bg-ai-subtle", icon: "sparkles", color: "text-icon-ai", confirm: "ai" }
};

type ModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** The message under the title (Body/S, secondary). */
  description?: ReactNode;
  tone?: ModalTone;
  /** Replaces the tone's icon, e.g. "lock" for "Confirm it's you"; null for none (a form, like Report this listing). */
  icon?: IconName | null;
  /** "l" (560 wide) for a longer form; "m" (440) otherwise. */
  size?: "m" | "l";
  /** The confirm button's look when it differs from the tone's, e.g. orange "Send report" (Figma). */
  confirmVariant?: ButtonVariant;
  /** Extra content between the message and the buttons: a password field, a reason box, a list. */
  children?: ReactNode;
  confirmLabel?: string;
  /** Left out for a message that only needs closing: then the one button says `cancelLabel` ("OK" by default). */
  onConfirm?: () => void;
  cancelLabel?: string;
  /** The confirm button is waiting for the server: both buttons are disabled and Escape/outside clicks don't close. */
  busy?: boolean;
  /** Set when `children` contain a form: the confirm button submits it (so Enter works and fields are validated). */
  formId?: string;
};

/**
 * The one shared Modal (project rule): confirmations ("Delete this address?") and the result of a confirmed action. Radix
 * Dialog does the hard parts: focus moves in and is trapped, Escape closes, focus returns to the button that opened it,
 * the page behind can't be scrolled or read by screen readers. Figma: 440 wide, 24 padding, radius 16, Shadow/xl on a
 * 55% navy scrim; on phones it's a bottom sheet.
 */
export function Modal({ open, onOpenChange, title, description, tone = "default", icon, size = "m", confirmVariant, children, confirmLabel = "Confirm", onConfirm, cancelLabel, busy, formId }: ModalProps) {
  const t = TONE[tone];
  const onlyClose = !onConfirm && !formId;
  const close = (
    <Dialog.Close
      disabled={busy}
      className="-m-2 flex size-9 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted disabled:opacity-50"
      aria-label="Close"
    >
      <Icon name="x" size={20} />
    </Dialog.Close>
  );
  // Radix gives focus back to its own Trigger button; this Modal is opened from code (any button, a finished request),
  // so it remembers what had focus when it opened and returns there when it closes (keyboard users keep their place).
  // Two ways in: Radix asks where to put focus (onOpenAutoFocus), or a field inside takes it first (autoFocus). Radix
  // doesn't ask then, but the focus event says where focus came from (onFocus).
  const returnFocusTo = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Overlay className="vd-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-bg-inverse/55 sm:p-4">
          <Dialog.Content
            className={cn(
              // Auto margins (not align-items) put it at the bottom on phones and in the middle from sm up, and become 0 when the
              // Modal is taller than the screen, so its top can still be scrolled to (centering would push it out of reach).
              "vd-modal relative mt-auto flex w-full flex-col gap-4 bg-bg-page p-6 shadow-xl outline-none sm:mb-auto",
              "rounded-t-xl pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:max-w-full sm:rounded-xl sm:pb-6",
              size === "l" ? "sm:w-[560px]" : "sm:w-[440px]"
            )}
            {...(description ? {} : { "aria-describedby": undefined })}
            onOpenAutoFocus={() => {
              returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onFocus={(e) => {
              const from = e.relatedTarget;
              if (!returnFocusTo.current && from instanceof HTMLElement && !e.currentTarget.contains(from)) returnFocusTo.current = from;
            }}
            onCloseAutoFocus={(e) => {
              const el = returnFocusTo.current;
              returnFocusTo.current = null;
              if (el?.isConnected) {
                e.preventDefault();
                el.focus();
              }
            }}
          >
            {icon === null ? (
              // No icon: the title and the close button share the top row.
              <div className="flex items-start justify-between gap-4">
                <Dialog.Title className="type-heading-h3 text-text-primary">{title}</Dialog.Title>
                {close}
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between">
                  <span aria-hidden className={cn("flex size-11 items-center justify-center rounded-full", t.wrap)}>
                    <Icon name={icon ?? t.icon} size={22} className={t.color} />
                  </span>
                  {close}
                </div>
                <Dialog.Title className="type-heading-h3 text-text-primary">{title}</Dialog.Title>
              </>
            )}
            {description && <Dialog.Description className="type-body-s text-text-secondary">{description}</Dialog.Description>}
            {children}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Dialog.Close asChild>
                <Button variant={onlyClose ? t.confirm : "outline"} disabled={busy} className="max-sm:w-full">
                  {cancelLabel ?? (onlyClose ? "OK" : "Cancel")}
                </Button>
              </Dialog.Close>
              {!onlyClose && (
                <Button
                  variant={confirmVariant ?? t.confirm}
                  busy={busy}
                  className="max-sm:w-full"
                  type={formId ? "submit" : "button"}
                  form={formId}
                  onClick={formId ? undefined : onConfirm}
                >
                  {confirmLabel}
                </Button>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
