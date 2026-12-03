import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { googleConnectError } from "@/auth/googleErrors";
import { useGoogleEnabled } from "@/auth/signIn";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmFields } from "./ConfirmFields";
import { ConfirmGateModal } from "./ConfirmGateModal";
import { SettingRow } from "./parts";
import { problem, securityKey, type SecurityOverview } from "./securityApi";
import { useConfirmGate } from "./useConfirmGate";
import { useConfirmItsYou } from "./useConfirmItsYou";

type Stage = "password" | "confirm" | "sure" | "done" | "failed";

/**
 * Figma "Google sign-in". Connect: confirm it's you, then Google (a page load; the API sends people back here with the
 * result). Disconnect: needs a password first, then confirm it's you, then "Disconnect Google?". One Modal per button, so
 * focus never leaves it between the steps.
 */
export function GoogleRow({ data, onCreatePassword }: { data: SecurityOverview; onCreatePassword: () => void }) {
  const enabled = useGoogleEnabled();
  const gate = useConfirmGate("connect Google");
  const connected = data.google.connected;
  return (
    <SettingRow icon="globe" title="Google sign-in" note={connected ? `Connected as ${data.google.email}` : "Not connected"}>
      {connected ? (
        <Disconnect data={data} onCreatePassword={onCreatePassword} />
      ) : (
        enabled && (
          <Button variant="outline" size="s" aria-label="Connect Google" aria-busy={gate.asking || undefined} onClick={() => gate.ask(() => window.location.assign("/api/v1/auth/google/start?mode=connect"))}>
            Connect
          </Button>
        )
      )}
      <ConfirmGateModal gate={gate} />
    </SettingRow>
  );
}

function Disconnect({ data, onCreatePassword }: { data: SecurityOverview; onCreatePassword: () => void }) {
  const client = useQueryClient();
  const formId = useId();
  const confirm = useConfirmItsYou();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("confirm");
  const [failure, setFailure] = useState("");
  const show = (s: Stage) => {
    setStage(s);
    setOpen(true);
  };
  const fail = (err: unknown) => {
    setFailure(problem(err));
    show("failed");
  };
  const askWho = () => confirm.begin.mutate(undefined, { onSuccess: (r) => show(r.confirmed ? "sure" : "confirm"), onError: fail });

  const disconnect = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/google/disconnect")),
    onSuccess: () => show("done"),
    onError: (err) => (err instanceof ApiError && err.code === "REAUTH_REQUIRED" ? askWho() : fail(err))
  });

  const close = (next: boolean) => {
    setOpen(next);
    // Refreshed on closing: it removes this button and its Modal, which would cut the "disconnected" message short.
    if (!next && stage === "done") void client.invalidateQueries({ queryKey: securityKey });
  };
  const look = {
    password: { icon: "key", title: "Create a password first", description: "Google is your only way to sign in. Create a password first, then you can disconnect Google. We'll email you a link.", confirmLabel: "Create a password" },
    confirm: { icon: "lock", title: "Confirm it's you", description: confirm.describe("disconnect Google"), confirmLabel: "Confirm" },
    sure: { tone: "danger", title: "Disconnect Google?", description: `You won't be able to sign in with ${data.google.email} on Google anymore. You can still sign in with your email and password.`, confirmLabel: "Disconnect" },
    done: { tone: "success", title: "Google disconnected", description: "From now on, sign in with your email and password." },
    failed: { tone: "danger", title: "That didn't work", description: failure }
  } as const;

  return (
    <>
      <Button
        variant="ghost"
        size="s"
        aria-label="Disconnect Google"
        aria-busy={confirm.begin.isPending || undefined}
        onClick={() => {
          if (confirm.begin.isPending) return;
          if (data.hasPassword) askWho();
          else show("password");
        }}
      >
        Disconnect
      </Button>
      <Modal
        open={open}
        onOpenChange={close}
        {...look[stage]}
        formId={stage === "confirm" ? formId : undefined}
        onConfirm={
          stage === "sure"
            ? () => disconnect.mutate()
            : stage === "password"
              ? () => {
                  setOpen(false);
                  onCreatePassword();
                }
              : undefined
        }
        busy={confirm.busy || confirm.begin.isPending || disconnect.isPending}
      >
        {stage === "confirm" && (
          <form
            id={formId}
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              confirm.submit(() => setStage("sure"));
            }}
          >
            <ConfirmFields {...confirm.fields} />
          </form>
        )}
      </Modal>
    </>
  );
}

/** What happened at Google, from the address the API sent the browser back to (?google=connected or ?error=…). */
export function GoogleResult() {
  const [params, setParams] = useSearchParams();
  const [result] = useState(() => ({ connected: params.get("google") === "connected", error: params.get("error") }));
  const [open, setOpen] = useState(result.connected || result.error !== null);
  const close = () => {
    setOpen(false);
    setParams({}, { replace: true }); // a reload or a shared link doesn't show it again
  };
  return result.connected ? (
    <Modal open={open} onOpenChange={close} tone="success" title="Google connected" description="Next time, Continue with Google signs you straight in." />
  ) : (
    <Modal open={open} onOpenChange={close} tone="danger" title="Google wasn't connected" description={googleConnectError(result.error ?? "")} />
  );
}
