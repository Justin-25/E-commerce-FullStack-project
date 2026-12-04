import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { AuthHead } from "./parts";

/** The emailed link is /account/two-step-reset#token=…: after `#`, so the token never reaches a server or its logs. */
const tokenFromHash = (hash: string) => new URLSearchParams(hash.replace(/^#/, "")).get("token");
type Result = "done" | "invalid" | "failed";

/**
 * /account/two-step-reset (Figma "Confirm Two-Step Reset" and its results): the owner's half of Support's reset of
 * two-step verification (7c). Opened from an email, signed out, so it sits with the sign-in pages, not behind sign-in.
 * The token is read once and taken out of the address bar. Done: every sign-in has ended (this browser's too), so
 * "Sign in" loads the sign-in page fresh, forgetting anything kept in memory.
 */
export default function TwoStepResetPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => tokenFromHash(location.hash));
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    if (location.hash) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: location.state });
  }, [location, navigate]);

  const reset = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/two-factor-reset", { body: { token: token ?? "" } })),
    onSuccess: () => setResult("done"),
    onError: (err) => {
      if (err instanceof ApiError && (err.code === "INVALID_LINK" || err.code === "VALIDATION_ERROR")) return setResult("invalid");
      setFailure(err instanceof ApiError ? err.message : "Something went wrong. Please try again."); // suspended, can't reach Vendora…
      setResult("failed");
    }
  });

  return (
    <>
      <AuthHead icon="shield-check" title="Reset two-step verification?">
        You asked Vendora support to reset it because you lost your authenticator app and your backup codes. After this you sign in with your password, then
        set it up again.
      </AuthHead>
      <Alert tone="warning" title="You'll be signed out everywhere">
        Every device is signed out and no device stays trusted, so only you can set two-step verification up again.
      </Alert>
      {/* Not `busy` (disabled) while it works: it keeps focus, so the result Modal can give it back. */}
      <Button
        variant="primary"
        size="l"
        fullWidth
        aria-busy={reset.isPending || undefined}
        onClick={() => {
          if (reset.isPending || result === "done") return;
          if (!token) return setResult("invalid"); // the link lost its token
          reset.mutate();
        }}
      >
        Reset two-step verification
      </Button>
      <p className="type-body-s text-text-secondary">Didn&apos;t ask for this? Close this page: nothing changes. Then tell Vendora support.</p>

      <Modal
        open={result === "done"}
        onOpenChange={() => window.location.assign("/sign-in")}
        tone="success"
        title="Two-step verification is off"
        description="You were signed out everywhere. Sign in with your password; sellers and admins set two-step verification up again right after."
        cancelLabel="Sign in"
      />
      <Modal
        open={result === "invalid"}
        onOpenChange={() => setResult(null)}
        tone="danger"
        title="This link doesn't work anymore"
        description="It expired after 24 hours, was already used, or a newer request replaced it. Contact Vendora support for a new one."
      />
      <Modal open={result === "failed"} onOpenChange={() => setResult(null)} tone="danger" title="That didn't work" description={failure} />
    </>
  );
}
