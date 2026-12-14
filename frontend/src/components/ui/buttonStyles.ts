import { cn } from "@/lib/cn";

// Button sizes and styles from the Figma "Button" component. Hover isn't drawn in Figma: primary uses bg/accent-hover and
// danger bg/danger-hover (Figma variables), the others a small, instant color change (only opacity and transform are
// animated, a project rule).
export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "ai" | "danger";
export type ButtonSize = "l" | "m" | "s";

export const BUTTON_ICON_SIZE: Record<ButtonSize, number> = { l: 20, m: 18, s: 16 };

const SIZE: Record<ButtonSize, string> = {
  l: "h-12 px-6 rounded-lg type-label-l",
  m: "h-10 px-4 rounded-md type-label-m",
  s: "h-8 px-3 rounded-md type-label-s"
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-bg-accent text-text-on-accent hover:bg-bg-accent-hover",
  secondary: "bg-bg-inverse text-text-inverse hover:bg-bg-inverse-soft",
  outline: "bg-bg-page text-text-primary inset-ring inset-ring-border-strong hover:bg-bg-subtle",
  ghost: "text-text-primary hover:bg-bg-muted",
  ai: "bg-bg-ai text-text-inverse hover:bg-bg-ai/90",
  // A shade darker (red/700), like primary: fading it to 90% left white text at 4.35:1, under WCAG AA's 4.5:1.
  danger: "bg-bg-danger text-text-inverse hover:bg-bg-danger-hover"
};

export function buttonClass({ variant = "primary", size = "m", fullWidth = false }: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean } = {}) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap",
    "transition-transform duration-150 ease-vendora active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    SIZE[size],
    VARIANT[variant],
    fullWidth && "w-full"
  );
}

// IconButton: M 40 / S 32, round.
export type IconButtonVariant = "ghost" | "outline" | "subtle" | "inverse" | "ai";
export type IconButtonSize = "m" | "s";
export const ICON_BUTTON_ICON_SIZE: Record<IconButtonSize, number> = { m: 20, s: 16 };

const ICON_VARIANT: Record<IconButtonVariant, string> = {
  ghost: "text-icon-primary hover:bg-bg-muted",
  outline: "bg-bg-page text-icon-primary inset-ring inset-ring-border-default hover:bg-bg-subtle",
  subtle: "bg-bg-muted text-icon-primary hover:bg-bg-muted/70",
  inverse: "bg-bg-inverse text-icon-inverse hover:bg-bg-inverse-soft",
  // Header/Mobile's "Ask AI" button: the Subtle style recolored to the AI colors.
  ai: "bg-bg-ai-subtle text-icon-ai hover:bg-bg-ai-muted"
};

export function iconButtonClass({ variant = "ghost", size = "m" }: { variant?: IconButtonVariant; size?: IconButtonSize } = {}) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-full",
    "transition-transform duration-150 ease-vendora active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-50",
    size === "m" ? "size-10" : "size-8",
    ICON_VARIANT[variant]
  );
}
