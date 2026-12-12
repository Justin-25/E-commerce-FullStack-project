import { Outlet, ScrollRestoration } from "react-router";
import { AccountDeletedNotice } from "@/auth/AccountDeletedNotice";
import { useResumeAfterGoogle } from "@/auth/useResumeAfterGoogle";
import { CartSync } from "@/cart/CartSync";
import { WishlistNoticeProvider } from "@/catalog/WishlistNoticeProvider";
import { AssistantProvider } from "./AssistantProvider";

/** Around every page: back/forward returns to where you were on the page; a new page starts at the top. */
export function Root() {
  useResumeAfterGoogle();
  return (
    <>
      <ScrollRestoration />
      <AccountDeletedNotice />
      <CartSync />
      <WishlistNoticeProvider>
        <AssistantProvider>
          <Outlet />
        </AssistantProvider>
      </WishlistNoticeProvider>
    </>
  );
}
