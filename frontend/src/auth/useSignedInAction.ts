import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { safeNext, withNext } from "./authUtils";
import { meKey, meQuery, type User } from "./session";

/**
 * For a button that needs an account (a heart, Follow, Report): does it for someone signed in, and sends a visitor to
 * sign in and back to this page. Right after a page loads it isn't known yet who's there: then it waits for the answer
 * instead of sending a signed-in person to sign in.
 */
export function useSignedInAction(): (action: () => void) => void {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  return (action) => {
    const go = (user: User | null) => (user ? action() : void navigate(withNext("/sign-in", safeNext(pathname + search))));
    const known = client.getQueryData<User | null>(meKey);
    if (known !== undefined) return go(known);
    // Not answered (the API can't be reached): like a visitor. Left the page meanwhile: nothing happens any more.
    void client
      .ensureQueryData(meQuery)
      .catch(() => null)
      .then((user) => {
        if (here.current) go(user);
      });
  };
}
