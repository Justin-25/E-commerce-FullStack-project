import { Outlet, ScrollRestoration } from "react-router";
import { AccountDeletedNotice } from "@/auth/AccountDeletedNotice";
import { useResumeAfterGoogle } from "@/auth/useResumeAfterGoogle";

/** Around every page: back/forward returns to where you were on the page; a new page starts at the top. */
export function Root() {
  useResumeAfterGoogle();
  return (
    <>
      <ScrollRestoration />
      <AccountDeletedNotice />
      <Outlet />
    </>
  );
}
