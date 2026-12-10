import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { safeNext } from "@/auth/authUtils";
import { meKey } from "@/auth/session";
import { Icon } from "@/components/icons/Icon";
import { ManualKey } from "@/components/twoStep/ManualKey";
import { QrCode } from "@/components/twoStep/QrCode";
import { useTwoStepSetup } from "@/components/twoStep/useTwoStepSetup";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { OtpInput } from "@/components/ui/OtpInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { BackupCodesPage } from "./BackupCodesPage";
import { ConfirmGateModal } from "./ConfirmGateModal";
import { securityKey } from "./securityApi";
import { useConfirmGate } from "./useConfirmGate";

const SECURITY = "/account/security";
const card = "flex flex-col items-start gap-4 rounded-xl border border-border-default bg-bg-page p-4 lg:p-6";

/**
 * /account/security/two-step (Figma "Set Up Two-Step", then "Backup Codes"). The API wants "Confirm it's you" for both
 * steps: the app becomes the proof for that very check. "Turn on" asks for it before coming here; opened directly, or
 * after the 10 minutes, the page asks itself. `?next=` (only a page on this site) is where it goes when done: "Open your
 * store" sends people here and gets them back.
 */
export default function TwoStepPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const done = safeNext(params.get("next"), SECURITY);
  const back = done === SECURITY ? "Sign-in & security" : done.startsWith("/seller/onboarding") ? "Open your store" : "Back";
  const gate = useConfirmGate("turn on two-step verification");
  const [codes, setCodes] = useState<string[] | null>(null);
  const two = useTwoStepSetup({
    onOn: (on) => {
      setCodes(on.backupCodes);
      void client.invalidateQueries({ queryKey: securityKey });
      void client.invalidateQueries({ queryKey: meKey });
      void client.invalidateQueries({ queryKey: ["seller-store"] }); // "Open your store" can go on now
    },
    onRefused: (code) => {
      if (code !== "REAUTH_REQUIRED") return false;
      gate.ask(two.retry); // the 10 minutes ran out: confirm, then the same code goes again
      return true;
    }
  });
  if (codes) return <BackupCodesPage codes={codes} onDone={() => void navigate(done)} />;

  return (
    <>
      <title>Set up two-step verification · Vendora</title>
      <Link to={done} className="flex items-center gap-1.5 self-start type-label-s text-text-primary hover:underline">
        <Icon name="chevron-left" size={16} />
        {back}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">Set up two-step verification</h1>
        <p className="type-body-s text-text-secondary">You'll enter a code from an app on your phone each time you sign in.</p>
      </div>

      {two.setupError === "REAUTH_REQUIRED" && (
        <Alert
          title="Confirm it's you first"
          action={
            <Button variant="outline" size="s" aria-busy={gate.asking || undefined} onClick={() => gate.ask(() => void two.setup.refetch())}>
              Continue
            </Button>
          }
        >
          We ask before adding an authenticator app, so nobody else can add theirs.
        </Alert>
      )}
      {two.setupError === "CONFLICT" && (
        <Alert
          title="Two-step verification is already on"
          action={
            done !== SECURITY ? (
              <ButtonLink to={done} variant="outline" size="s">
                Continue
              </ButtonLink>
            ) : undefined
          }
        >
          You can manage it in Sign-in & security.
        </Alert>
      )}
      {two.setupError && two.setupError !== "REAUTH_REQUIRED" && two.setupError !== "CONFLICT" && (
        <Alert
          tone="danger"
          title="We couldn't start the set-up"
          action={
            <Button variant="outline" size="s" onClick={() => void two.setup.refetch()}>
              Try again
            </Button>
          }
        >
          {two.setup.error?.message}
        </Alert>
      )}
      {two.setup.isPending && (
        <div className={card} aria-busy="true">
          <span className="sr-only">Loading…</span>
          <Skeleton className="size-49 rounded-lg" />
        </div>
      )}

      {two.setup.data && (
        <form
          noValidate
          className="contents"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            two.submit();
          }}
        >
          <section className={card}>
            <Badge>Step 1 of 2</Badge>
            <div className="flex w-full flex-col items-center gap-5 sm:flex-row sm:items-start sm:gap-8">
              <QrCode text={two.setup.data.otpauthUri} label="QR code for your authenticator app" />
              <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
                <h2 className="type-heading-h3 text-text-primary">Scan this QR code</h2>
                <p className="type-body-s text-text-secondary">Open Google Authenticator, Microsoft Authenticator or any authenticator app and scan the code.</p>
                <ManualKey value={two.setup.data.manualKey} />
              </div>
            </div>
          </section>
          <section className={card}>
            <Badge>Step 2 of 2</Badge>
            <h2 className="type-heading-h4 text-text-primary">Enter the 6-digit code from the app</h2>
            <OtpInput label="6-digit code from the app" {...two.field} />
            <Button type="submit" variant="primary" size="l" busy={two.busy} className="max-sm:w-full">
              Turn on two-step verification
            </Button>
            <p className="type-body-xs text-text-secondary">Next, you'll save 10 backup codes in case you lose your phone.</p>
          </section>
        </form>
      )}
      <ConfirmGateModal gate={gate} />
    </>
  );
}
