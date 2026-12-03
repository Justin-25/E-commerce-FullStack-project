import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { withNext } from "@/auth/authUtils";
import { useFinishSignIn } from "@/auth/signIn";
import { BackupCodes } from "@/components/twoStep/BackupCodes";
import { ManualKey } from "@/components/twoStep/ManualKey";
import { QrCode } from "@/components/twoStep/QrCode";
import { useTwoStepSetup, type TwoStepOn } from "@/components/twoStep/useTwoStepSetup";
import { Button } from "@/components/ui/Button";
import { OtpInput } from "@/components/ui/OtpInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { AuthHead, FormError, LinkRow, TextLink } from "./parts";

/**
 * Figma "Set Up Two-Step · Sign-in" → "Backup Codes · Sign-in": sellers and admins must turn two-step on before they're
 * signed in. The pending sign-in lives in an httpOnly cookie for a few minutes.
 */
export default function SetUpTwoStepForm({ next }: { next: string }) {
  const navigate = useNavigate();
  const finish = useFinishSignIn(next);
  const [on, setOn] = useState<TwoStepOn | null>(null);
  const startOver = () => void navigate(withNext("/sign-in", next), { replace: true, state: { notice: "expired" } });
  const two = useTwoStepSetup({
    onOn: setOn,
    onRefused: (code) => {
      if (code !== "CHALLENGE_EXPIRED" && code !== "UNAUTHORIZED") return false;
      startOver();
      return true;
    }
  });

  if (on) {
    return (
      <>
        <AuthHead icon="key" title="Save your backup codes">
          Each code works once if you can't use your authenticator app. Keep them somewhere safe, like a password manager or a printed page.
        </AuthHead>
        <BackupCodes codes={on.backupCodes} doneLabel="Continue to Vendora" onDone={() => (on.signedIn ? finish(on.signedIn) : startOver())} />
      </>
    );
  }

  const over = two.setupError === "UNAUTHORIZED";
  return (
    <form
      noValidate
      className="contents"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        two.submit();
      }}
    >
      <AuthHead icon="shield-check" title="Set up two-step verification">
        Seller and admin accounts need it. Scan the code with an authenticator app on your phone, then enter the 6-digit code it shows.
      </AuthHead>
      {two.setupError && (
        <FormError title={over ? "Please sign in again" : "We couldn't start the set-up"}>
          {over ? "That took a while, so for your security the sign-in started over." : (two.setup.error?.message ?? "Please try again.")}
        </FormError>
      )}
      {two.setup.isPending && <Skeleton className="size-49 self-center rounded-lg" />}
      {two.setup.data && (
        <>
          <div className="flex justify-center">
            <QrCode text={two.setup.data.otpauthUri} label="QR code for your authenticator app" />
          </div>
          <ManualKey value={two.setup.data.manualKey} />
          <OtpInput label="6-digit code from the app" {...two.field} />
          <Button type="submit" variant="primary" size="l" fullWidth busy={two.busy}>
            Turn on and continue
          </Button>
        </>
      )}
      <LinkRow text={two.setupError ? undefined : "Not now?"}>
        <TextLink to={withNext("/sign-in", next)}>Back to sign in</TextLink>
      </LinkRow>
    </form>
  );
}
