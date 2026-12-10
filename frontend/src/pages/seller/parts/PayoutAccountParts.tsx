import type { ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { RadioCards } from "@/components/ui/RadioCards";
import { SelectField } from "@/components/ui/SelectField";
import { BANKS, payoutSummary, type PayoutAccount, type PayoutMethod } from "../onboarding/onboardingState";
import type { PayoutAccountForm } from "./usePayoutAccount";

/** A saved payout account as "GCash •••• 4567" and its name, with room for a badge and a button on the right. */
export function PayoutSummary({ account, badge, action }: { account: PayoutAccount; badge?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] p-4 inset-ring inset-ring-border-default">
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-bg-muted">
        <Icon name={account.method === "GCASH" ? "smartphone" : "banknote"} size={20} className="text-icon-primary" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex flex-wrap items-center gap-2 type-label-m text-text-primary">
          {payoutSummary(account)}
          {badge}
        </p>
        <p className="truncate type-body-xs text-text-secondary">{account.accountName}</p>
      </div>
      {action}
    </div>
  );
}

/**
 * The payout form's fields: GCash or a bank, the bank, the account name and the full number. With a saved `account`
 * the number's helper names it, and "Keep …" goes back to it without saving (`keep={false}`: the page has its own Cancel).
 */
export function PayoutFields({ pay, account, keep = true }: { pay: PayoutAccountForm; account: PayoutAccount | null; keep?: boolean }) {
  const gcash = pay.form.method === "GCASH";
  return (
    <>
      <RadioCards<PayoutMethod>
        legend="Payout method"
        hideLegend
        value={pay.form.method}
        onChange={pay.setMethod}
        className="grid gap-3 sm:grid-cols-2"
        options={[
          { value: "GCASH", title: "GCash", description: "Your GCash mobile number", icon: "smartphone" },
          { value: "BANK", title: "Bank account", description: "BDO, BPI, Metrobank and 10 more", icon: "banknote" }
        ]}
      />
      {!gcash && (
        <SelectField label="Bank" value={pay.form.bankName} onChange={pay.set("bankName")} error={pay.errors.bankName} id={pay.fieldId("bankName")}>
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
        <FormField label="Account name" autoComplete="name" maxLength={100} value={pay.form.accountName} onChange={pay.set("accountName")} error={pay.errors.accountName} id={pay.fieldId("accountName")} />
        <FormField
          label={gcash ? "GCash number" : "Account number"}
          type={gcash ? "tel" : "text"}
          inputMode={gcash ? "tel" : "numeric"}
          autoComplete="off"
          placeholder={gcash ? "0917 123 4567" : "10 to 16 digits"}
          maxLength={24}
          value={pay.form.accountNumber}
          onChange={pay.set("accountNumber")}
          error={pay.errors.accountNumber}
          id={pay.fieldId("accountNumber")}
          helper={account ? `Saved: ${payoutSummary(account)}. Enter the full number of the new account.` : undefined}
        />
      </div>
      {account && keep && (
        <Button variant="ghost" size="s" className="self-start" onClick={pay.cancel}>
          Keep {payoutSummary(account)}
        </Button>
      )}
    </>
  );
}
