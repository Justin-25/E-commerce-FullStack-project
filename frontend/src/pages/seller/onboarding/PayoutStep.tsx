import type { FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/pages/auth/parts";
import { ConfirmGateModal } from "@/pages/account/security/ConfirmGateModal";
import { PayoutFields, PayoutSummary } from "../parts/PayoutAccountParts";
import { usePayoutAccount } from "../parts/usePayoutAccount";
import { StepActions, StepCard } from "./OnboardingParts";
import { useLeaveGuard } from "./useLeaveGuard";
import type { Onboarding } from "./onboardingState";

/**
 * Step 3, "Payout account": GCash or one of the 13 banks the API lists (PUT /seller/store/payout-account). Only the
 * last 4 digits ever come back, so a saved account shows as "GCash •••• 4567" with Change. After the store was
 * submitted, a change asks "Confirm it's you" first (the API answers REAUTH_REQUIRED) and the owner gets an email.
 */
export function PayoutStep({ o, onDone, onBack }: { o: Onboarding; onDone: () => void; onBack: () => void }) {
  const account = o.store!.payoutAccount;
  const pay = usePayoutAccount(account);
  const guard = useLeaveGuard(pay.changed);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!pay.editing) return onDone();
    pay.submit(() => {
      guard.release();
      onDone();
    });
  };

  return (
    <StepCard
      step="payout"
      title="Where should we send your money?"
      intro="Payouts go out every Monday from ₱100, once we've checked the account. Use an account in your name or your business's name."
    >
      <form id={pay.formId} noValidate onSubmit={submit} className="flex flex-col gap-5">
        {pay.formError && <FormError>{pay.formError}</FormError>}
        {!pay.editing && account ? (
          <PayoutSummary
            account={account}
            action={
              <Button variant="outline" size="s" onClick={pay.edit}>
                Change
              </Button>
            }
          />
        ) : (
          <PayoutFields pay={pay} account={account} />
        )}
        <StepActions back={onBack}>
          <Button type="submit" variant="primary" size="l" trailingIcon="arrow-right" busy={pay.busy} className="max-sm:w-full">
            Continue to review
          </Button>
        </StepActions>
      </form>
      <ConfirmGateModal gate={pay.gate} />
      {guard.modal}
    </StepCard>
  );
}
