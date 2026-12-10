import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormError } from "@/pages/auth/parts";
import { problem } from "@/pages/account/security/securityApi";
import { onboardingKey, renewSession } from "./onboardingApi";
import { StepActions, StepCard } from "./OnboardingParts";
import { DOCUMENT_NAMES, MISSING, payoutSummary, type Onboarding, type StepId } from "./onboardingState";

/**
 * Step 4, "Review and submit" (replaces Figma's "First product", decided 2026-12-10: product photos need the seller
 * role, which submitting gives). A summary of the three steps with Edit links, what's still missing, then POST
 * /seller/store/submit. The store becomes PENDING, the account a seller; the session is renewed for the new role.
 */
export function ReviewStep({ o, onBack }: { o: Onboarding; onBack: () => void }) {
  const store = o.store!;
  const client = useQueryClient();
  const [formError, setFormError] = useState("");
  const missingBox = useRef<HTMLDivElement>(null);
  const again = store.status === "CHANGES_REQUESTED";
  // The new seller role comes first (renewSession), then the page shows the store as under review: in the other
  // order, the page would see a shopper with a submitted store and renew a second time.
  const submit = useMutation({
    mutationFn: async () => {
      const answer = await unwrap(api.POST("/api/v1/seller/store/submit"));
      if (answer.refreshSession) await renewSession(client);
      return answer;
    },
    onSuccess: (answer) => client.setQueryData(onboardingKey, answer)
  });

  const send = async () => {
    setFormError("");
    if (o.missing.length) {
      missingBox.current?.focus();
      return;
    }
    try {
      await submit.mutateAsync();
      window.scrollTo(0, 0); // the page becomes "We're reviewing your store"
    } catch (err) {
      // 409 incomplete (something changed in another tab) or 403 (rejected, suspended): show the latest state.
      if (err instanceof ApiError && (err.status === 409 || err.status === 403)) void client.invalidateQueries({ queryKey: onboardingKey });
      setFormError(problem(err));
    }
  };

  const v = store.verification;
  const business = v.businessType === "REGISTERED_BUSINESS";
  const docs = store.documents.map((d) => DOCUMENT_NAMES[d.type]);
  const account = store.payoutAccount;
  return (
    <StepCard
      step="review"
      title={again ? "Check your changes and submit again" : "Check and submit"}
      intro="We review new stores in 1–2 business days and email you. You can add products while we review; they go live once your store is approved."
    >
      {formError && <FormError>{formError}</FormError>}
      {o.missing.length > 0 && (
        // A group with a name, so moving focus here (Submit with steps missing) says what it is.
        <div ref={missingBox} tabIndex={-1} role="group" aria-label="Finish these first" className="outline-none">
          <Alert tone="warning" title="Finish these first">
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
              {o.missing.map((m) => (
                <li key={m}>
                  <Link to={`?step=${MISSING[m].step}`} className="underline">
                    {MISSING[m].text}
                  </Link>
                </li>
              ))}
            </ul>
          </Alert>
        </div>
      )}
      <Summary title="Store details" step="details">
        <Row label="Store name">{store.name}</Row>
        <Row label="Category">{store.category?.name ?? "Not chosen yet"}</Row>
        <Row label="Ships from">{store.shipsFrom ?? "Not added yet"}</Row>
        <Row label="Logo">{store.logoUrl ? "Added" : "None (your initials are shown)"}</Row>
      </Summary>
      <Summary title="Business verification" step="verification">
        <Row label="Seller type">{business ? "Registered business" : "Individual seller"}</Row>
        <Row label={business ? "Business name" : "Full name"}>{v.legalName ?? "Not added yet"}</Row>
        {business && <Row label="DTI / SEC no.">{v.registrationNo ?? "Not added yet"}</Row>}
        <Row label="TIN">{v.tinLast3 ? `Ending in ${v.tinLast3}` : "Not added yet"}</Row>
        <Row label="Documents">{docs.length ? docs.join(", ") : "None yet"}</Row>
      </Summary>
      <Summary title="Payout account" step="payout">
        <Row label="Account">{account ? payoutSummary(account) : "Not added yet"}</Row>
        {account && <Row label="Account name">{account.accountName}</Row>}
      </Summary>
      <p className="type-body-xs text-text-secondary">
        By submitting, you agree to Vendora's{" "}
        <Link to="/info/terms" className="underline">
          Terms of service
        </Link>
        .
      </p>
      <StepActions back={onBack}>
        <Button variant="primary" size="l" trailingIcon="arrow-right" busy={submit.isPending} onClick={() => void send()} className="max-sm:w-full">
          {again ? "Submit again" : "Submit for review"}
        </Button>
      </StepActions>
    </StepCard>
  );
}

function Summary({ title, step, children }: { title: string; step: StepId; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-[10px] p-4 inset-ring inset-ring-border-default">
      <div className="flex items-center justify-between gap-3">
        <h2 className="type-label-m text-text-primary">{title}</h2>
        <ButtonLink to={`?step=${step}`} variant="ghost" size="s" icon="pencil" className="-my-1.5" aria-label={`Edit ${title.toLowerCase()}`}>
          Edit
        </ButtonLink>
      </div>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[140px_minmax(0,1fr)]">{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="type-body-xs text-text-secondary sm:type-body-s">{label}</dt>
      <dd className="-mt-1.5 type-body-s break-words text-text-primary sm:mt-0">{children}</dd>
    </div>
  );
}
