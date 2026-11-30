import { Outlet } from "react-router";
import { BottomNav } from "./BottomNav";
import { SkipLink } from "./SkipLink";
import { StoreFooter } from "./StoreFooter";
import { StoreHeader } from "./StoreHeader";

/** The shop: header, the page, footer; on phones and tablets the tab bar is fixed at the bottom (space is kept for it). */
export function StoreLayout() {
  return (
    <div className="flex min-h-dvh flex-col pb-[calc(3.75rem+max(1.5rem,env(safe-area-inset-bottom)))] lg:pb-0">
      <SkipLink />
      <StoreHeader />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <StoreFooter />
      <BottomNav />
    </div>
  );
}
