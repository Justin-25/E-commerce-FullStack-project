import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { meKey } from "@/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { OtpInput } from "@/components/ui/OtpInput";
import { formatDate } from "@/lib/time";
import { linkClass } from "@/pages/auth/linkStyle";
import { ConfirmGateModal } from "./ConfirmGateModal";
import { SecurityCard, SettingRow } from "./parts";
import { attemptsNote, problem, securityKey, type SecurityOverview } from "./securityApi";
import { useConfirmGate } from "./useConfirmGate";

type Ask = { kind: "off" | "codes"; open: boolean; n: number };

/** Figma "Two-step verification": off → Turn on; on → Remove (shoppers only: it's required for sellers and admins) and Get new codes. */
export function TwoStepCard({ twoFactor, onNewCodes }: { twoFactor: SecurityOverview["twoFactor"]; onNewCodes: (codes: string[]) => void }) {
  const navigate = useNavigate();
  const gate = useConfirmGate("turn on two-step verification");
  const [ask, setAsk] = useState<Ask>({ kind: "off", open: false, n: 0 });
  const open = (kind: Ask["kind"]) => setAsk((a) => ({ kind, open: true, n: a.n + 1 }));
  return (
    <SecurityCard title="Two-step verification" aside={<Badge variant={twoFactor.enabled ? "success" : "neutral"}>{twoFactor.enabled ? "On" : "Off"}</Badge>}>
      <p className="pb-3 type-body-xs text-text-secondary">Required for sellers and admins. After your password, you'll enter a code from your authenticator app.</p>
      <ul>
        {twoFactor.enabled ? (
          <>
            <SettingRow icon="smartphone" tone="success" title="Authenticator app" note={twoFactor.enabledAt ? `Added ${formatDate(twoFactor.enabledAt)}` : undefined}>
              {!twoFactor.required && (
                <Button variant="ghost" size="s" aria-label="Remove authenticator app" onClick={() => open("off")}>
                  Remove
                </Button>
              )}
            </SettingRow>
            <SettingRow icon="key" title="Backup codes" note={`${twoFactor.backupCodesLeft} of 10 unused · use one if you lose your phone`}>
              <Button variant="outline" size="s" onClick={() => open("codes")}>
                Get new codes
              </Button>
            </SettingRow>
          </>
        ) : (
          <SettingRow icon="smartphone" title="Authenticator app" note="Not set up">
            <Button variant="outline" size="s" aria-label="Turn on two-step verification" aria-busy={gate.asking || undefined} onClick={() => gate.ask(() => void navigate("/account/security/two-step"))}>
              Turn on
            </Button>
          </SettingRow>
        )}
      </ul>
      <ConfirmGateModal gate={gate} />
      <TwoStepModal key={ask.n} kind={ask.kind} open={ask.open} onOpenChange={(o) => setAsk((a) => ({ ...a, open: o }))} onNewCodes={onNewCodes} />
    </SecurityCard>
  );
}

/** Figma "Turn Off Two-Step" (app or backup code) and "Get New Codes" (app code only, like the API). */
function TwoStepModal({ kind, open, onOpenChange, onNewCodes }: { kind: Ask["kind"]; open: boolean; onOpenChange: (open: boolean) => void; onNewCodes: (codes: string[]) => void }) {
  const client = useQueryClient();
  const formId = useId();
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [error, setError] = useState<string>();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: securityKey });
    void client.invalidateQueries({ queryKey: meKey });
  };
  const onError = (err: unknown) => {
    if (!(err instanceof ApiError)) return setError(problem(err));
    if (err.code === "INVALID_CODE") return setError((useBackup ? "That backup code isn't right or was already used." : "That code isn't right.") + attemptsNote(err));
    setError(err.field("code") ?? err.field("backupCode") ?? err.message);
  };
  const turnOff = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/2fa/disable", { body: useBackup ? { backupCode: backupCode.trim() } : { code } })),
    onSuccess: refresh,
    onError
  });
  const renew = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/2fa/backup-codes", { body: { code } })),
    onSuccess: ({ backupCodes }) => {
      onOpenChange(false);
      refresh();
      onNewCodes(backupCodes);
    },
    onError
  });
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setError(undefined);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (useBackup ? !backupCode.trim() : code.length !== 6) return setError(useBackup ? "Enter one of your backup codes" : "Enter the 6-digit code from the app");
    setError(undefined);
    (kind === "off" ? turnOff : renew).mutate();
  };

  if (turnOff.isSuccess) {
    return <Modal open={open} onOpenChange={onOpenChange} tone="success" title="Two-step verification is off" description="Signing in no longer asks for a code. You can turn it on again anytime." />;
  }
  const look =
    kind === "off"
      ? ({
          tone: "danger",
          title: "Turn off two-step verification?",
          description: `Signing in won't ask for a code anymore. Your backup codes stop working and no device stays trusted. To turn it off, enter ${useBackup ? "one of your backup codes" : "the code from your authenticator app"}.`,
          confirmLabel: "Turn off"
        } as const)
      : ({ icon: "key", title: "Get new backup codes?", description: "Your old backup codes stop working. To get 10 new ones, enter the code from your authenticator app.", confirmLabel: "Get new codes" } as const);
  return (
    <Modal open={open} onOpenChange={onOpenChange} {...look} formId={formId} busy={turnOff.isPending || renew.isPending}>
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col items-start gap-4">
        {useBackup ? (
          <FormField label="Backup code" leadingIcon="key" placeholder="kq7mz-4hx2p" autoComplete="off" autoCapitalize="none" spellCheck={false} value={backupCode} onChange={(e) => edit(setBackupCode)(e.target.value)} error={error} autoFocus className="w-full" />
        ) : (
          <OtpInput label="6-digit code from your authenticator app" value={code} onChange={edit(setCode)} error={error} autoFocus />
        )}
        {kind === "off" && (
          <button
            type="button"
            className={linkClass}
            onClick={() => {
              setUseBackup((b) => !b);
              setError(undefined);
            }}
          >
            {useBackup ? "Use your authenticator app instead" : "Use a backup code instead"}
          </button>
        )}
      </form>
    </Modal>
  );
}
