import { Link, Outlet } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { Logo } from "@/components/brand/Logo";
import { Icon, type IconName } from "@/components/icons/Icon";
import { info } from "./links";
import { SkipLink } from "./SkipLink";

const PROMISES: [IconName, string][] = [
  ["shield-check", "Buyer protection on every order"],
  ["lock", "Pay with GCash, Maya, card or cash on delivery"],
  ["sparkles", "Vendora AI tracks orders and finds deals for you"]
];

/**
 * Figma "AuthBrandPanel": 640 px, 56 padding, logo at the top, the promise at the bottom. The background is the photo
 * under its dark gradient, exported from Figma as one image (plugin "Export images", then `npm run images` → public/images/auth-panel.webp,
 * 1280 × 1800). Navy shows while it loads. It's a CSS background on a panel that phones hide, so phones never download it.
 */
function AuthBrandPanel() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-160 shrink-0 flex-col justify-between bg-bg-inverse bg-[url(/images/auth-panel.webp)] bg-cover bg-center p-14 lg:flex">
      <Logo inverse className="self-start" />
      <div className="flex flex-col gap-6">
        <p className="type-display-l text-text-inverse">One account. 2M+ products from 12,000 trusted sellers.</p>
        {PROMISES.map(([icon, text]) => (
          <p key={text} className="flex items-center gap-3 type-body-m text-text-inverse">
            <Icon name={icon} size={20} />
            {text}
          </p>
        ))}
      </div>
    </aside>
  );
}

/** Sign in, create account, verify email, two-step, forgot/reset password: brand panel + a 400 px form column. */
export function AuthLayout() {
  const assistant = useAssistant();
  return (
    <div className="flex min-h-dvh bg-bg-page">
      <SkipLink />
      <AuthBrandPanel />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden items-center justify-between px-10 py-6 lg:flex">
          <Link to="/" className="flex items-center gap-1.5 type-label-s text-text-primary hover:underline">
            <Icon name="chevron-left" size={18} />
            Back to shopping
          </Link>
          <button type="button" onClick={() => assistant.open()} className="flex items-center gap-1.5 type-label-s text-text-ai hover:underline">
            <Icon name="sparkles" size={16} />
            Need help? Ask Vendora AI
          </button>
        </div>
        <div className="flex h-14 items-center justify-between px-3 lg:hidden">
          <Link to="/" aria-label="Back to shopping" className="flex size-10 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted">
            <Icon name="chevron-left" size={20} />
          </Link>
          <Logo />
          <Link to={info("help-center")} className="px-2 type-label-s text-text-secondary">
            Help
          </Link>
        </div>
        <main id="main" tabIndex={-1} className="flex flex-1 justify-center px-6 pb-10 pt-4 outline-none lg:items-center lg:px-0 lg:pb-12 lg:pt-6">
          <div className="flex w-full max-w-[400px] flex-col gap-5">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
