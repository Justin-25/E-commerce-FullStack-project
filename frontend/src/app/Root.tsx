import { Outlet, ScrollRestoration } from "react-router";

/** Around every page: back/forward returns to where you were on the page; a new page starts at the top. */
export function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}
