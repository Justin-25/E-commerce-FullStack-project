import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { takeRememberedNext } from "./authUtils";
import { useMe } from "./session";

/**
 * After "Continue with Google", the API sends people to the home page. If they had been on their way somewhere (the
 * sign-in page's ?next=, e.g. checkout), that page was kept in this tab and is opened now, once.
 */
export function useResumeAfterGoogle(): void {
  const signedIn = Boolean(useMe().data);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!signedIn || pathname !== "/") return;
    const next = takeRememberedNext();
    if (next && next !== "/") navigate(next, { replace: true });
  }, [signedIn, pathname, navigate]);
}
