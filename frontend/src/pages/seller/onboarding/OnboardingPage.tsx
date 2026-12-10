import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useMe } from "@/auth/session";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { LoadError } from "@/pages/account/security/parts";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/time";
import { DetailsStep } from "./DetailsStep";
import { renewSession, useOnboarding } from "./onboardingApi";
import { CARD, PAGE, PhoneProgress, StatusCard, STEP_TITLE_ID, StepsPanel, WhySell } from "./OnboardingParts";
import { nextStep, previousStep, stepFrom, viewOf, type Onboarding, type StepId } from "./onboardingState";
import { PayoutStep } from "./PayoutStep";
import { ReviewStep } from "./ReviewStep";
import { VerificationStep } from "./VerificationStep";

/** Where the two-step set-up brings people back to (a safe address on this site: authUtils safeNext). */
export const TWO_STEP_FOR_STORE = `/account/security/two-step?next=${encodeURIComponent("/seller/onboarding")}`;

/**
 * /seller/onboarding, "Open your store" (Figma "Seller Onboarding — Desktop"; phone layout built from it, decided
 * 2026-12-10). Any signed-in account can open it (RequireAuth): a shopper starts a store here. GET /seller/store says
 * where the account is: two-step first, then the four steps while the store is a draft (or changes were asked for),
 * else where the store stands: under review, open, rejected or suspended.
 */
export default function OnboardingPage() {
  const me = useMe();
  const state = useOnboarding();
  return (
    <div className={PAGE}>
      <title>Open your store · Vendora</title>
      {state.isPending || !me.data ? (
        <Loading />
      ) : state.isError ? (
        <LoadError what="your store" onRetry={() => void state.refetch()} />
      ) : (
        <View o={state.data} role={me.data.role} />
      )}
    </div>
  );
}

function View({ o, role }: { o: Onboarding; role: "CUSTOMER" | "SELLER" | "ADMIN" }) {
  const view = viewOf(o, role);
  const store = o.store;
  const client = useQueryClient();
  // Submitted on another device, or the renewal after submitting failed: the pass still says shopper, so Seller Center
  // would send them away. One renewal brings the seller role.
  const renewed = useRef(false);
  const stale = (view === "pending" || view === "approved" || view === "suspended") && role === "CUSTOMER";
  useEffect(() => {
    if (!stale || renewed.current) return;
    renewed.current = true;
    void renewSession(client);
  }, [stale, client]);

  if (view === "steps") return <Steps o={o} />;
  if (view === "admin")
    return (
      <StatusCard icon="lock" title="Admin accounts can't open a store" actions={<ButtonLink to="/admin" variant="primary">Back to Admin</ButtonLink>}>
        <p>Use a separate account to sell on Vendora.</p>
      </StatusCard>
    );
  if (view === "two_factor")
    return (
      <StatusCard
        icon="shield-check"
        title="Turn on two-step verification first"
        actions={
          <>
            <ButtonLink to={TWO_STEP_FOR_STORE} variant="primary" size="l">
              Set up two-step verification
            </ButtonLink>
            <ButtonLink to="/" variant="ghost" size="l">
              Not now
            </ButtonLink>
          </>
        }
      >
        <p>Sellers sign in with a code from an authenticator app as well as their password, so nobody else can get into your store or your payouts.</p>
        <p>It takes about 2 minutes. You'll come back here when it's on.</p>
      </StatusCard>
    );
  if (!store) return null; // the views below all have a store
  if (view === "pending")
    return (
      <StatusCard
        icon="clock"
        tone="success"
        title={`Thanks! We're reviewing ${store.name}`}
        actions={
          <>
            <ButtonLink to="/seller/products/new" variant="primary" size="l" icon="plus">
              Add your first product
            </ButtonLink>
            <ButtonLink to="/seller" variant="outline" size="l">
              Go to Seller Center
            </ButtonLink>
          </>
        }
      >
        <p>Review takes 1–2 business days. We'll email you as soon as it's done.</p>
        <p>While you wait, you can add products. They go live once your store is approved.</p>
      </StatusCard>
    );
  if (view === "approved")
    return (
      <StatusCard
        icon="circle-check"
        tone="success"
        title={`${store.name} is open`}
        actions={
          <>
            <ButtonLink to="/seller" variant="primary" size="l">
              Go to Seller Center
            </ButtonLink>
            <ButtonLink to={`/stores/${store.slug}`} variant="outline" size="l">
              View your store
            </ButtonLink>
          </>
        }
      >
        <p>{store.approvedAt ? `Approved on ${formatDate(store.approvedAt)}. ` : ""}Your products are visible to shoppers.</p>
      </StatusCard>
    );
  if (view === "rejected")
    return (
      <StatusCard icon="circle-x" tone="danger" title="We couldn't approve your store" actions={<ButtonLink to="/" variant="outline" size="l">Back to shopping</ButtonLink>}>
        {store.review?.note && <Note label="From our review team">{store.review.note}</Note>}
        <p>This decision is final. If you think it's a mistake, contact us.</p>
      </StatusCard>
    );
  // suspended
  return (
    <StatusCard icon="alert-triangle" tone="warning" title={`${store.name} is suspended`} actions={<ButtonLink to="/seller" variant="primary" size="l">Go to Seller Center</ButtonLink>}>
      {store.suspension?.reason && <Note label="Reason">{store.suspension.reason}</Note>}
      <p>
        {store.suspension?.until ? `Your store is hidden from shoppers until ${formatDate(store.suspension.until)}. ` : "Your store is hidden from shoppers. "}
        You can still ship orders that are already paid.
      </p>
    </StatusCard>
  );
}

function Note({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-bg-subtle p-4">
      <p className="type-label-s text-text-primary">{label}</p>
      <p className="type-body-s whitespace-pre-line text-text-primary">{children}</p>
    </div>
  );
}

/**
 * The four steps. The open step is in the address (?step=verification), so Back, reload and a shared link work; with
 * none (or one that can't open yet), the first step that isn't done. Layout (Figma, 1,200 wide): steps 260 · form ·
 * "Why sell" 300 from 1280 px; from 1024 "Why sell" moves under the steps; phones get a short bar above the form.
 */
function Steps({ o }: { o: Onboarding }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const step = stepFrom(params.get("step"), o);
  const go = (to: StepId) => void navigate({ search: `?step=${to}` });
  // A new step: back to the top, with focus on its title so screen readers start there (not on the first load).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById(STEP_TITLE_ID)?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  const review = o.store?.status === "CHANGES_REQUESTED" ? o.store.review : null;
  return (
    <>
      <PhoneProgress o={o} current={step} />
      <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* From 1024 px: the steps, with "Why sell" under them until there's room for a third column (1280 px). */}
        <div className="hidden lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-6">
          <StepsPanel o={o} current={step} />
          <WhySell className="xl:hidden" />
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
          {o.store?.status === "CHANGES_REQUESTED" && (
            <Alert tone="warning" title="Our review team asked for changes">
              {review?.note && <p className="whitespace-pre-line">{review.note}</p>}
              <p className={cn(review?.note && "mt-1")}>Update what's asked, then submit again from the last step.</p>
            </Alert>
          )}
          {step === "details" && <DetailsStep key="details" o={o} onDone={() => go(nextStep("details"))} />}
          {step === "verification" && <VerificationStep key="verification" o={o} onDone={() => go(nextStep("verification"))} onBack={() => go(previousStep("verification"))} />}
          {step === "payout" && <PayoutStep key="payout" o={o} onDone={() => go(nextStep("payout"))} onBack={() => go(previousStep("payout"))} />}
          {step === "review" && <ReviewStep key="review" o={o} onBack={() => go(previousStep("review"))} />}
        </div>
        {/* Phones and tablets: under the form. From 1280 px: the third column. */}
        <WhySell className="lg:max-xl:hidden xl:col-start-3 xl:row-start-1" />
      </div>
    </>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="grid items-start gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
      <span className="sr-only">Loading…</span>
      <div className="hidden flex-col gap-3 lg:flex">
        <Skeleton className="h-7 w-44" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
      <div className={cn(CARD, "flex flex-col gap-5 p-4 sm:p-6 lg:p-8")}>
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-28" />
      </div>
    </div>
  );
}
