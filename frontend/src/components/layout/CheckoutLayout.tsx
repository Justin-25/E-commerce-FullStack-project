import { Link, Outlet } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { CONTAINER } from "./links";
import { SkipLink } from "./SkipLink";

/**
 * Figma "Header/Checkout": nothing to wander off to while paying. Desktop: logo · "Secure checkout" · AI help;
 * phones: back to the cart · "Secure checkout" · AI. No footer or tab bar. Light grey page like the payment screens.
 */
export function CheckoutLayout() {
  const assistant = useAssistant();
  return (
    <div className="flex min-h-dvh flex-col bg-bg-subtle">
      <SkipLink />
      <header className="border-b border-border-default bg-bg-page">
        <div className={cn(CONTAINER, "hidden h-18 items-center justify-between lg:flex")}>
          <Logo />
          <p className="flex items-center gap-2 type-label-m text-text-primary">
            <Icon name="lock" size={18} />
            Secure checkout
          </p>
          <button type="button" onClick={() => assistant.open()} className="flex items-center gap-1.5 type-label-s text-text-ai hover:underline">
            <Icon name="sparkles" size={16} />
            Need help? Ask Vendora AI
          </button>
        </div>
        <div className="flex h-14 items-center justify-between px-3 lg:hidden">
          <Link to="/cart" aria-label="Back to cart" className="flex size-10 items-center justify-center rounded-full text-icon-primary">
            <Icon name="chevron-left" size={24} />
          </Link>
          <p className="flex items-center gap-2 type-label-m text-text-primary">
            <Icon name="lock" size={18} />
            Secure checkout
          </p>
          <button type="button" onClick={() => assistant.open()} aria-label="Ask Vendora AI" className="flex size-10 items-center justify-center rounded-full text-icon-ai">
            <Icon name="sparkles" size={22} />
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
    </div>
  );
}
