import { Navigate, useLocation } from "react-router";

/** The old two-step address: the step now lives on the sign-in page (where the Google callback sends it too). */
export function TwoStepRedirect() {
  const { search } = useLocation();
  const next = new URLSearchParams(search).get("next");
  return <Navigate to={`/sign-in?step=two-factor${next ? `&next=${encodeURIComponent(next)}` : ""}`} replace />;
}
