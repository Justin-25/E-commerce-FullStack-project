import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { RadioCards } from "@/components/ui/RadioCards";
import { SelectField } from "@/components/ui/SelectField";
import { FormError } from "@/pages/auth/parts";
import { ConfirmGateModal } from "@/pages/account/security/ConfirmGateModal";
import { problem } from "@/pages/account/security/securityApi";
import { useConfirmGate } from "@/pages/account/security/useConfirmGate";
import { onboardingKey, useOnboardingChange } from "./onboardingApi";
import { StepActions, StepCard } from "./OnboardingParts";
import { useLeaveGuard } from "./useLeaveGuard";
import { BANKS, checkPayout, payoutSummary, type BankName, type Errors, type Onboarding, type PayoutField, type PayoutForm, type PayoutMethod } from "./onboardingState";

const ORDER: PayoutField[] = ["bankName", "accountName", "accountNumber"];

/**
 * Step 3, "Payout account": GCash or one of the 13 banks the API lists (PUT /seller/store/payout-account). Only the
 * last 4 digits ever come back, so a saved account shows as "GCash •••• 4567" with Change. After the store was
 * submitted, a change asks "Confirm it's you" first (the API answers REAUTH_REQUIRED) and the owner gets an email.
 */
export function PayoutStep({ o, onDone, onBack }: { o: Onboarding; onDone: () => void; onBack: () => void }) {
  const account = o.store!.payoutAccount;
  const client = useQueryClient();
  const formId = useId();
  const initial: PayoutForm = { method: account?.method ?? "GCASH", bankName: account?.bankName ?? "", accountName: account?.accountName ?? "", accountNumber: "" };
  const [editing, setEditing] = useState(account === null);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors<PayoutField>>({});
  const [formError, setFormError] = useState("");
  const changed = editing && (form.method !== initial.method || form.bankName !== initial.bankName || form.accountName !== initial.accountName || form.accountNumber !== "");
  const guard = useLeaveGuard(changed);
  const gate = useConfirmGate("change where your payouts go");

  const save = useOnboardingChange((f: PayoutForm) =>
    unwrap(
      api.PUT("/api/v1/seller/store/payout-account", {
        body:
          f.method === "GCASH"
            ? { method: "GCASH", accountName: f.accountName.trim(), accountNumber: f.accountNumber.trim() }
            : { method: "BANK", bankName: f.bankName as BankName, accountName: f.accountName.trim(), accountNumber: f.accountNumber.trim() }
      })
    )
  );

  const fieldId = (k: PayoutField) => `${formId}-${k}`;
  const focusFirst = (found: Errors<PayoutField>) => document.getElementById(fieldId(ORDER.find((k) => found[k]) ?? "accountName"))?.focus();
  const set = (k: PayoutField) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const send = async () => {
    try {
      await save.mutateAsync(form);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REAUTH_REQUIRED") return gate.ask(() => void send());
      if (err instanceof ApiError && err.fields.length) {
        const fromApi = Object.fromEntries(err.fields.map((f) => [f.path, f.message])) as Errors<PayoutField>;
        setErrors(fromApi);
        focusFirst(fromApi);
      } else {
        if (err instanceof ApiError && err.status === 403) void client.invalidateQueries({ queryKey: onboardingKey });
        setFormError(problem(err));
      }
      return;
    }
    guard.release();
    onDone();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!editing) return onDone();
    const found = checkPayout(form);
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    void send();
  };

  const gcash = form.method === "GCASH";
  return (
    <StepCard
      step="payout"
      title="Where should we send your money?"
      intro="Payouts go out every Monday from ₱100, once we've checked the account. Use an account in your name or your business's name."
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-5">
        {formError && <FormError>{formError}</FormError>}
        {!editing && account ? (
          <div className="flex items-center gap-3 rounded-[10px] p-4 inset-ring inset-ring-border-default">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-bg-muted">
              <Icon name={account.method === "GCASH" ? "smartphone" : "banknote"} size={20} className="text-icon-primary" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="type-label-m text-text-primary">{payoutSummary(account)}</p>
              <p className="truncate type-body-xs text-text-secondary">{account.accountName}</p>
            </div>
            <Button variant="outline" size="s" onClick={() => setEditing(true)}>
              Change
            </Button>
          </div>
        ) : (
          <>
            <RadioCards<PayoutMethod>
              legend="Payout method"
              hideLegend
              value={form.method}
              onChange={(method) => {
                setForm((f) => ({ ...f, method, accountNumber: "" }));
                setErrors({});
              }}
              className="grid gap-3 sm:grid-cols-2"
              options={[
                { value: "GCASH", title: "GCash", description: "Your GCash mobile number", icon: "smartphone" },
                { value: "BANK", title: "Bank account", description: "BDO, BPI, Metrobank and 10 more", icon: "banknote" }
              ]}
            />
            {!gcash && (
              <SelectField label="Bank" value={form.bankName} onChange={set("bankName")} error={errors.bankName} id={fieldId("bankName")}>
                <option value="" disabled>
                  Choose your bank
                </option>
                {BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </SelectField>
            )}
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <FormField label="Account name" autoComplete="name" maxLength={100} value={form.accountName} onChange={set("accountName")} error={errors.accountName} id={fieldId("accountName")} />
              <FormField
                label={gcash ? "GCash number" : "Account number"}
                type={gcash ? "tel" : "text"}
                inputMode={gcash ? "tel" : "numeric"}
                autoComplete="off"
                placeholder={gcash ? "0917 123 4567" : "10 to 16 digits"}
                maxLength={24}
                value={form.accountNumber}
                onChange={set("accountNumber")}
                error={errors.accountNumber}
                id={fieldId("accountNumber")}
                helper={account ? `Saved: ${payoutSummary(account)}. Enter the full number of the new account.` : undefined}
              />
            </div>
            {account && (
              <Button
                variant="ghost"
                size="s"
                className="self-start"
                onClick={() => {
                  setEditing(false);
                  setForm(initial);
                  setErrors({});
                }}
              >
                Keep {payoutSummary(account)}
              </Button>
            )}
          </>
        )}
        <StepActions back={onBack}>
          <Button type="submit" variant="primary" size="l" trailingIcon="arrow-right" busy={save.isPending || gate.asking} className="max-sm:w-full">
            Continue to review
          </Button>
        </StepActions>
      </form>
      <ConfirmGateModal gate={gate} />
      {guard.modal}
    </StepCard>
  );
}
