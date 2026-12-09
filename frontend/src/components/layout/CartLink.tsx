import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { cartLabel } from "./links";

const Bubble = ({ count, className }: { count: number; className: string }) => (
  <span aria-hidden className={`absolute flex size-[18px] items-center justify-center rounded-full bg-bg-accent type-label-xs text-text-on-accent ${className}`}>
    {count > 99 ? "99+" : count}
  </span>
);

/**
 * The cart icon with its orange count bubble. Header (Figma): a 24 px cart in a 34 × 30 box, the 18 px bubble top-right.
 * Tab bar: the 22 px icon keeps the other tabs' size (so the labels line up), the bubble hangs off its corner.
 */
export function CartGlyph({ count, tab = false }: { count?: number; tab?: boolean }) {
  const show = count !== undefined && count > 0;
  if (tab)
    return (
      <span className="relative inline-flex">
        <Icon name="cart" size={22} />
        {show && <Bubble count={count} className="-right-2.5 -top-1.5" />}
      </span>
    );
  return (
    <span className="relative inline-flex h-[30px] w-[34px] items-end">
      <Icon name="cart" size={24} />
      {show && <Bubble count={count} className="right-0 top-0" />}
    </span>
  );
}

/**
 * A link to the cart that says how many items are in it. The name is hidden text, not aria-label: the visible "Cart"
 * and bubble are hidden from screen readers instead, so the name starts with the word on screen (WCAG "label in name").
 */
export function CartLink({ count, withLabel }: { count?: number; withLabel?: boolean }) {
  return (
    <Link to="/cart" className="inline-flex items-center gap-2 text-icon-primary">
      <CartGlyph count={count} />
      {withLabel && (
        <span aria-hidden className="type-label-s text-text-primary">
          Cart
        </span>
      )}
      <span className="sr-only">{cartLabel(count)}</span>
    </Link>
  );
}
