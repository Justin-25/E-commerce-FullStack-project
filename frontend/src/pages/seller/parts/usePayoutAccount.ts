import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { problem } from "@/pages/account/security/securityApi";
import { useConfirmGate } from "@/pages/account/security/useConfirmGate";
import { onboardingKey, useOnboardingChange } from "../onboarding/onboardingApi";
import { checkPayout, type BankName, type Errors, type PayoutAccount, type PayoutField, type PayoutForm, type PayoutMethod } from "../onboarding/onboardingState";

const ORDER: PayoutField[] = ["bankName", "accountName", "accountNumber"];

const startForm = (account: PayoutAccount | null): PayoutForm => ({
  method: account?.method ?? "GCASH",
  bankName: account?.bankName ?? "",
  accountName: account?.accountName ?? "",
  accountNumber: ""
});

/**
 * Where payouts go, as onboarding step 3 and Store settings change it: PUT /seller/store/payout-account. Only the last
 * 4 digits ever come back, so a saved account is a summary until "Change". Once the store was submitted the API
 * answers REAUTH_REQUIRED, so the change waits for "Confirm it's you" (`gate`) and then runs again; the owner gets an
 * email about it.
 */
export function usePayoutAccount(account: PayoutAccount | null) {
  const client = useQueryClient();
  const formId = useId();
  const [editing, setEditing] = useState(account === null);
  const [form, setForm] = useState(() => startForm(account));
  const [errors, setErrors] = useState<Errors<PayoutField>>({});
  const [formError, setFormError] = useState("");
  const initial = startForm(account);
  const changed = editing && (form.method !== initial.method || form.bankName !== initial.bankName || form.accountName !== initial.accountName || form.accountNumber !== "");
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
  const setMethod = (method: PayoutMethod) => {
    setForm((f) => ({ ...f, method, accountNumber: "" }));
    setErrors({});
  };

  const send = async (then: () => void) => {
    let saved;
    try {
      saved = await save.mutateAsync(form);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REAUTH_REQUIRED") return gate.ask(() => void send(then));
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
    // Back to the summary of what was saved (the full number is never kept here).
    setEditing(false);
    setForm(startForm(saved.store?.payoutAccount ?? null));
    then();
  };

  /** Checks the form, then saves it; `then` runs once it went through (after "Confirm it's you" if asked). */
  const submit = (then: () => void = () => {}) => {
    setFormError("");
    const found = checkPayout(form);
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    void send(then);
  };
  const cancel = () => {
    setEditing(false);
    setForm(initial);
    setErrors({});
    setFormError("");
  };

  return { formId, form, errors, formError, editing, changed, set, setMethod, fieldId, submit, cancel, edit: () => setEditing(true), busy: save.isPending || gate.asking, gate };
}

export type PayoutAccountForm = ReturnType<typeof usePayoutAccount>;
