import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

type Result = "done" | "invalid" | "failed";

/**
 * /unsubscribe?token=… (Figma "Unsubscribe", "Unsubscribed", "Unsubscribe · Link Not Valid"), the link in price-drop
 * emails. Signed out is fine: the signed token is the proof. Nothing happens on opening, only on the button (decided
 * 2026-12-04): email security scanners open links by themselves and would turn people's emails off. Mail apps' own
 * Unsubscribe button (List-Unsubscribe-Post) goes straight to the API in one click.
 */
export default function UnsubscribePage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState("");

  const stop = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/notifications/unsubscribe", { params: { query: { token } } })),
    onSuccess: () => setResult("done"),
    onError: (err) => {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR") return setResult("invalid");
      setFailure(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setResult("failed");
    }
  });
  const close = () => {
    if (result === "done") void navigate("/"); // nothing left to do here
    setResult(null);
  };

  return (
    <div className="flex justify-center bg-bg-subtle px-4 py-6 lg:py-24">
      <title>Stop price-drop emails · Vendora</title>
      <section className="flex w-full max-w-120 flex-col items-center gap-4 rounded-xl border border-border-default bg-bg-page p-6 text-center lg:p-8">
        <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary lg:size-16">
          <Icon name="mail" size={28} />
        </span>
        <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">Stop price-drop emails?</h1>
        <p className="type-body-m text-text-secondary">We email you when something on your Wishlist gets cheaper. Emails about your orders and your account still arrive.</p>
        {/* Not `busy` (disabled) while it works: it keeps focus, so the result Modal can give it back. */}
        <Button
          variant="primary"
          size="l"
          fullWidth
          aria-busy={stop.isPending || undefined}
          onClick={() => {
            if (stop.isPending) return;
            if (!token) return setResult("invalid"); // the link lost its token (cut off when copied)
            stop.mutate();
          }}
        >
          Stop price-drop emails
        </Button>
        <ButtonLink to="/" variant="ghost">
          Keep getting them
        </ButtonLink>
      </section>

      <Modal open={result === "done"} onOpenChange={close} tone="success" title="Price-drop emails are off" description="You won't get them anymore. Emails about your orders and your account still arrive." />
      <Modal open={result === "invalid"} onOpenChange={close} tone="danger" title="This link isn't valid" description="It may be cut off or changed. Use the Unsubscribe link in your latest price-drop email." />
      <Modal open={result === "failed"} onOpenChange={close} tone="danger" title="That didn't work" description={failure} />
    </div>
  );
}
