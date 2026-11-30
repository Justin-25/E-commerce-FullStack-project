import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import {
  BUTTON_ICON_SIZE,
  ICON_BUTTON_ICON_SIZE,
  buttonClass,
  iconButtonClass,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonSize,
  type IconButtonVariant
} from "./buttonStyles";

type Look = { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; icon?: IconName; trailingIcon?: IconName };

function Content({ icon, trailingIcon, size = "m", busy, children }: Look & { busy?: boolean; children: ReactNode }) {
  const s = BUTTON_ICON_SIZE[size];
  return (
    <>
      {/* While busy the label stays (no spinner: the motion rules have no spinning), the button is disabled and says so. */}
      {busy ? <Icon name="loader" size={s} /> : icon && <Icon name={icon} size={s} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={s} />}
    </>
  );
}

type ButtonProps = Look & ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean };

/** Figma "Button": Primary, Secondary, Outline, Ghost, AI, Danger in L (48), M (40) and S (32). */
export function Button({ variant, size, fullWidth, icon, trailingIcon, busy, className, children, type = "button", disabled, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonClass({ variant, size, fullWidth }), className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      <Content icon={icon} trailingIcon={trailingIcon} size={size} busy={busy}>
        {children}
      </Content>
    </button>
  );
}

/** A link that looks like a Button (for navigation, so it stays a real link: open in new tab, right-click, etc.). */
export function ButtonLink({ variant, size, fullWidth, icon, trailingIcon, className, children, ...rest }: Look & LinkProps) {
  return (
    <Link className={cn(buttonClass({ variant, size, fullWidth }), className)} {...rest}>
      <Content icon={icon} trailingIcon={trailingIcon} size={size}>
        {children}
      </Content>
    </Link>
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  /** Read out by screen readers (there's no visible text). */
  label: string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
};

/** Figma "IconButton": Ghost, Outline, Subtle, Inverse; M 40 / S 32. */
export function IconButton({ icon, label, variant, size = "m", className, type = "button", ...rest }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} title={label} className={cn(iconButtonClass({ variant, size }), className)} {...rest}>
      <Icon name={icon} size={ICON_BUTTON_ICON_SIZE[size]} />
    </button>
  );
}
