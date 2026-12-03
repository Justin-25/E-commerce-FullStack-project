import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { maskEmail } from "@/auth/authUtils";
import { meKey } from "@/auth/session";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { OtpInput } from "@/components/ui/OtpInput";
import { ConfirmFields, ResendRow } from "./ConfirmFields";
import { problem, securityKey } from "./securityApi";
import { useConfirmItsYou } from "./useConfirmItsYou";

type Stage = "confirm" | "address" | "code" | "done" | "failed";

/**
 * "Change" beside the email address: confirm it's you → the new address → the code from its inbox → changed (Figma
 * "Change Email", "· Code", "Email Changed"). One Modal whose content moves on, so focus never leaves it in between.
 */
export function ChangeEmail() {
  const client = useQueryClient();
  const formId = useId();
  const confirm = useConfirmItsYou();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("confirm");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const go = (to: Stage) => {
    setError(undefined);
    setStage(to);
  };

  const askWho = () =>
    confirm.begin.mutate(undefined, {
      onSuccess: (r) => {
        go(r.confirmed ? "address" : "confirm");
        setOpen(true);
      },
      onError: () => {
        go("failed");
        setOpen(true);
      }
    });

  const start = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/email/change", { body: { newEmail: email.trim() } })),
    onSuccess: () => {
      setCode("");
      setResendAt(Date.now() + 60_000);
      go("code");
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "REAUTH_REQUIRED") return askWho(); // the 10 minutes ran out
      setError((err instanceof ApiError ? err.field("newEmail") : undefined) ?? problem(err));
    }
  });

  const finish = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/email/change/confirm", { body: { code } })),
    onSuccess: ({ user }) => {
      client.setQueryData(meKey, user);
      void client.invalidateQueries({ queryKey: securityKey });
      go("done");
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "CONFLICT") {
        setStage("address"); // taken meanwhile: choose another
        return setError(err.message);
      }
      setError(err instanceof ApiError && err.code === "INVALID_CODE" ? "That code isn't right, or it has expired." : problem(err));
    }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (stage === "confirm") return confirm.submit(() => go("address"));
    if (stage === "address") {
      if (!email.trim()) return setError("Enter the new email address");
      setError(undefined);
      return start.mutate();
    }
    if (code.length !== 6) return setError("Enter the 6-digit code");
    setError(undefined);
    finish.mutate();
  };

  const look = {
    confirm: { icon: "lock", title: "Confirm it's you", description: confirm.describe("change your email address"), confirmLabel: "Confirm" },
    address: { icon: "mail", title: "Change your email", description: "We'll send a 6-digit code to the new address to make sure it's yours. After that, you sign in with it.", confirmLabel: "Send code" },
    code: { icon: "mail", title: "Check your new inbox", description: `Enter the 6-digit code we sent to ${maskEmail(email.trim())}. It expires in 10 minutes.`, confirmLabel: "Change email" },
    done: { tone: "success", title: "Email address changed", description: `You'll sign in with ${email.trim()} from now on. We've also told your old address, in case it wasn't you.` },
    failed: { tone: "danger", title: "That didn't work", description: problem(confirm.begin.error) }
  } as const;
  const asks = stage === "confirm" || stage === "address" || stage === "code";

  return (
    <>
      <Button
        variant="ghost"
        size="s"
        aria-label="Change email address"
        // Not `busy` (disabled): a disabled button loses focus, and the Modal couldn't give it back when it closes.
        aria-busy={confirm.begin.isPending || undefined}
        onClick={() => {
          if (confirm.begin.isPending) return;
          setEmail("");
          askWho();
        }}
      >
        Change
      </Button>
      <Modal open={open} onOpenChange={setOpen} {...look[stage]} formId={asks ? formId : undefined} busy={confirm.busy || confirm.begin.isPending || start.isPending || finish.isPending}>
        {asks && (
          <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
            {stage === "confirm" && <ConfirmFields {...confirm.fields} />}
            {stage === "address" && (
              <FormField
                label="New email address"
                type="email"
                leadingIcon="mail"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(undefined);
                }}
                error={error}
                autoFocus
              />
            )}
            {stage === "code" && (
              <>
                <OtpInput
                  label="6-digit code from your new inbox"
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    setError(undefined);
                  }}
                  error={error}
                  autoFocus
                />
                <ResendRow resendAt={resendAt} onResend={() => start.mutate()} />
              </>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
