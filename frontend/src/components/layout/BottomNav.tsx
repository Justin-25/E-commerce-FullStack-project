import { NavLink, useLocation } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { useMe } from "@/auth/session";
import { useCartCount } from "@/cart/useCart";
import { Icon, type IconName } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { CartGlyph } from "./CartLink";
import { cartLabel } from "./links";

// Figma "BottomNav/Mobile": five tabs fixed to the bottom on phones and tablets. The current tab is Label/S in navy,
// the others Body/XS in grey; icons follow (Cart's is always navy); "Ask AI" is violet. The bottom padding grows on phones with a home indicator.

const item = "flex h-13 w-18 flex-col items-center gap-1";

function Tab({ to, icon, label, end, match, count }: { to: string; icon: IconName; label: string; end?: boolean; match?: (path: string) => boolean; count?: number }) {
  const { pathname } = useLocation();
  const isOn = (isActive: boolean) => (match ? match(pathname) : isActive);
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cn(item, isOn(isActive) ? "type-label-s text-text-primary" : "type-body-xs text-text-muted")}>
      {({ isActive }) => (
        <>
          <span className={cn("inline-flex", isOn(isActive) || icon === "cart" ? "text-icon-primary" : "text-icon-secondary")}>
            {icon === "cart" ? <CartGlyph tab count={count} /> : <Icon name={icon} size={22} />}
          </span>
          {/* Cart: the name is hidden text with the count (see CartLink), the visible label is hidden from screen readers. */}
          {icon === "cart" ? (
            <>
              <span aria-hidden>{label}</span>
              <span className="sr-only">{cartLabel(count)}</span>
            </>
          ) : (
            label
          )}
        </>
      )}
    </NavLink>
  );
}

export function BottomNav() {
  const assistant = useAssistant();
  const me = useMe().data;
  const cartCount = useCartCount();
  return (
    <nav
      aria-label="Main"
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 flex justify-between border-t border-border-default bg-bg-page px-2 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <Tab to="/" icon="home" label="Home" end />
      <Tab to="/search" icon="grid" label="Categories" />
      <button type="button" onClick={() => assistant.open()} className={cn(item, "type-body-xs text-text-ai")}>
        <Icon name="sparkles" size={22} className="text-icon-ai" />
        Ask AI
      </button>
      <Tab to="/cart" icon="cart" label="Cart" count={cartCount} />
      <Tab
        to={me ? "/account" : "/sign-in"}
        icon="user"
        label="Account"
        match={(p) => /^\/(account|orders|wishlist|sign-in)(\/|$)/.test(p)}
      />
    </nav>
  );
}
