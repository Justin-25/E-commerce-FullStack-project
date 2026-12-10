import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/time";
import { FormError } from "@/pages/auth/parts";
import { ConfirmGateModal } from "@/pages/account/security/ConfirmGateModal";
import { LoadError } from "@/pages/account/security/parts";
import { formatBytes } from "@/seller/uploads";
import { useOnboarding } from "../onboarding/onboardingApi";
import { CARD, Note } from "../onboarding/OnboardingParts";
import { DOCUMENT_NAMES, type Onboarding, type SellerStore, type StoreDocument } from "../onboarding/onboardingState";
import { useLeaveGuard } from "../onboarding/useLeaveGuard";
import { PayoutFields, PayoutSummary } from "../parts/PayoutAccountParts";
import { LogoPicker, StoreProfileFields } from "../parts/StoreProfileFields";
import { usePayoutAccount, type PayoutAccountForm } from "../parts/usePayoutAccount";
import { useStoreProfile, type StoreProfile } from "../parts/useStoreProfile";

/** Figma Seller Center cards: white, 1 px border, radius 16, 24 inside (20 on phones). */
const BOX = cn(CARD, "flex flex-col gap-5 p-5 sm:p-6");
const TWO_STEP_FOR_SETTINGS = `/account/security/two-step?next=${encodeURIComponent("/seller/store")}`;

/**
 * /seller/store, "Store settings" (no Figma screen: laid out like Figma "Add Product", decided 2026-12-10). The store's
 * profile, where payouts go and the business details we checked, each card saving on its own; the store's status on
 * the right (on top on phones). Same API as onboarding (GET /seller/store). A suspended or rejected store can look
 * but not change anything (the API refuses: store_suspended, store_rejected).
 */
export default function StoreSettingsPage() {
  const state = useOnboarding();
  if (state.isPending) return <Loading />;
  if (state.isError) return <LoadError what="your store" onRetry={() => void state.refetch()} />;
  const o = state.data;
  // Sellers always have a submitted store; this is for an account that somehow doesn't.
  if (!o.store || o.store.status === "DRAFT")
    return (
      <section className={cn(BOX, "max-w-160 items-start")}>
        <h2 className="type-heading-h4 text-text-primary">Finish opening your store</h2>
        <p className="type-body-s text-text-secondary">Your store's settings show up here once you've submitted it for review.</p>
        <ButtonLink to="/seller/onboarding" variant="primary" size="m" trailingIcon="arrow-right">
          Continue opening your store
        </ButtonLink>
      </section>
    );
  return <Settings key={o.store.id} o={o} store={o.store} />;
}

function Settings({ o, store }: { o: Onboarding; store: SellerStore }) {
  const readOnly = store.status === "SUSPENDED" || store.status === "REJECTED" || !o.twoFactorEnabled;
  const profile = useStoreProfile(store);
  const pay = usePayoutAccount(store.payoutAccount);
  // One guard for the whole page (React Router allows one): unsaved profile or payout changes ask before leaving
  // (not once the store is read-only: they can't be saved anyway).
  const guard = useLeaveGuard(!readOnly && (profile.changed || pay.changed), "page");

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-6">
      {/* First in reading order, so phones show it on top; from 1280 px it's the 360 px side column. */}
      <div className="flex flex-col gap-5 xl:sticky xl:top-8 xl:col-start-2 xl:row-start-1">
        <StatusCard store={store} />
      </div>
      <div className="flex min-w-0 flex-col gap-5 xl:col-start-1 xl:row-start-1">
        {!o.twoFactorEnabled && (
          <Alert
            tone="warning"
            title="Turn on two-step verification to change your store"
            action={
              <ButtonLink to={TWO_STEP_FOR_SETTINGS} variant="outline" size="s">
                Turn it on
              </ButtonLink>
            }
          >
            Sellers sign in with a code as well as their password, so nobody else can change your store or your payouts.
          </Alert>
        )}
        <ProfileCard store={store} p={profile} readOnly={readOnly} />
        <PayoutCard store={store} pay={pay} readOnly={readOnly} />
        <BusinessCard store={store} />
      </div>
      {guard.modal}
    </div>
  );
}

/** A card with an H4 title (its name for screen readers), a short line under it and a button on the right. */
function Card({ title, intro, aside, children }: { title: string; intro?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={BOX}>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 id={id} className="type-heading-h4 text-text-primary">
            {title}
          </h2>
          {aside}
        </div>
        {intro && <p className="type-body-s text-text-secondary">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * "Changes saved" and the like, said to screen readers too: the line is always on the page (hidden while empty), as a
 * live region has to be there before its words change.
 */
function Saved({ children }: { children: string }) {
  const nothing = children === NOTHING_TO_SAVE; // a plain note, not a success
  return (
    <p role="status" className={cn("flex items-center gap-1.5 type-body-xs", nothing ? "text-text-secondary" : "text-text-success", !children && "sr-only")}>
      {children && !nothing && <Icon name="circle-check" size={16} className="shrink-0" />}
      {children}
    </p>
  );
}
const NOTHING_TO_SAVE = "No changes to save.";

function ProfileCard({ store, p, readOnly }: { store: SellerStore; p: StoreProfile; readOnly: boolean }) {
  const [said, setSaid] = useState("");
  const [logoError, setLogoError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaid("");
    if (!p.changed) return setSaid(NOTHING_TO_SAVE);
    if (await p.submit()) setSaid("Changes saved.");
  };
  return (
    <Card title="Store profile" intro="What buyers see on your store page and next to your products.">
      <form id={p.formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        {p.formError && <FormError>{p.formError}</FormError>}
        <StoreProfileFields
          p={p}
          nameLocked
          disabled={readOnly}
          logo={<LogoPicker store={store} name={store.name} error={logoError} setError={setLogoError} disabled={readOnly} />}
        />
        {!readOnly && (
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            <Saved>{p.changed ? "" : said}</Saved>
            <Button type="submit" variant="primary" size="m" busy={p.busy} className="max-sm:w-full">
              Save changes
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function PayoutCard({ store, pay, readOnly }: { store: SellerStore; pay: PayoutAccountForm; readOnly: boolean }) {
  const account = store.payoutAccount;
  const [said, setSaid] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaid("");
    pay.submit(() => setSaid("Payout account changed. We've emailed you about it."));
  };
  const status = account?.verifiedAt ? <Badge variant="success">Verified</Badge> : <Badge variant="warning">Waiting for check</Badge>;
  return (
    <Card title="Payout account" intro="Payouts go out every Monday from ₱100, once we've checked the account.">
      {pay.formError && <FormError>{pay.formError}</FormError>}
      {account && !pay.editing ? (
        <PayoutSummary
          account={account}
          badge={status}
          action={
            !readOnly && (
              <Button
                variant="outline"
                size="s"
                onClick={() => {
                  setSaid("");
                  pay.edit();
                }}
              >
                Change
              </Button>
            )
          }
        />
      ) : !account && readOnly ? (
        <p className="type-body-s text-text-secondary">No payout account yet.</p>
      ) : (
        <form id={pay.formId} noValidate onSubmit={submit} className="flex flex-col gap-5">
          <PayoutFields pay={pay} account={account} keep={false} />
          <p className="flex items-start gap-2 type-body-xs text-text-secondary">
            <Icon name="shield-check" size={16} className="mt-px shrink-0" />
            To keep your money safe, we'll ask you to confirm it's you and email you about the change. We check the new account
            before payouts go to it.
          </p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {account && (
              <Button variant="ghost" size="m" onClick={pay.cancel} className="max-sm:w-full">
                Cancel
              </Button>
            )}
            <Button type="submit" variant="primary" size="m" busy={pay.busy} className="max-sm:w-full">
              Save payout account
            </Button>
          </div>
        </form>
      )}
      <Saved>{said}</Saved>
      <ConfirmGateModal gate={pay.gate} />
    </Card>
  );
}

function BusinessCard({ store }: { store: SellerStore }) {
  const v = store.verification;
  const business = v.businessType === "REGISTERED_BUSINESS";
  const fixing = store.status === "CHANGES_REQUESTED";
  return (
    <Card
      title="Business details"
      intro={
        fixing ? (
          <>
            Change these in the{" "}
            <Link to="/seller/onboarding" className="underline">
              steps to open your store
            </Link>
            , then submit again.
          </>
        ) : (
          "We checked these when we reviewed your store, so they can't be changed here."
        )
      }
      aside={
        !fixing && (
          <ButtonLink to="/info/contact" variant="ghost" size="s" icon="mail" className="-my-1.5 shrink-0">
            Contact us
          </ButtonLink>
        )
      }
    >
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[160px_minmax(0,1fr)]">
        <Row label="Seller type">{business ? "Registered business" : "Individual seller"}</Row>
        <Row label={business ? "Business name" : "Full name"}>{v.legalName ?? "Not added"}</Row>
        {business && <Row label="DTI / SEC no.">{v.registrationNo ?? "Not added"}</Row>}
        <Row label="TIN">{v.tinLast3 ? `Ending in ${v.tinLast3}` : "Not added"}</Row>
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="type-label-m text-text-primary">Documents</h3>
        {store.documents.length ? (
          <ul className="flex flex-col gap-2">
            {store.documents.map((d) => (
              <DocumentItem key={d.id} d={d} />
            ))}
          </ul>
        ) : (
          <p className="type-body-s text-text-secondary">None uploaded.</p>
        )}
      </div>
    </Card>
  );
}

const DOCUMENT_STATUS: Record<StoreDocument["status"], { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "Waiting for check", variant: "warning" },
  VERIFIED: { label: "Verified", variant: "success" },
  REJECTED: { label: "Not accepted", variant: "danger" }
};

function DocumentItem({ d }: { d: StoreDocument }) {
  const s = DOCUMENT_STATUS[d.status];
  const about = [d.format?.toUpperCase(), d.bytes ? formatBytes(d.bytes) : null, `added ${formatDate(d.createdAt)}`].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-[10px] px-4 py-3 inset-ring inset-ring-border-default">
      <Icon name="badge-check" size={20} className="shrink-0 text-icon-secondary" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="type-label-m text-text-primary">{DOCUMENT_NAMES[d.type]}</p>
        <p className="type-body-xs text-text-secondary">{about}</p>
      </div>
      <Badge variant={s.variant}>{s.label}</Badge>
    </li>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="type-body-xs text-text-secondary sm:type-body-s">{label}</dt>
      <dd className="-mt-1.5 type-body-s wrap-break-word text-text-primary sm:mt-0">{children}</dd>
    </div>
  );
}

const STATUS: Record<SellerStore["status"], { label: string; variant: BadgeVariant }> = {
  DRAFT: { label: "Not submitted", variant: "neutral" },
  PENDING: { label: "Under review", variant: "warning" },
  CHANGES_REQUESTED: { label: "Changes requested", variant: "warning" },
  APPROVED: { label: "Open", variant: "success" },
  REJECTED: { label: "Not approved", variant: "danger" },
  SUSPENDED: { label: "Suspended", variant: "danger" }
};

/** Where the store stands, and what (if anything) to do about it. */
function StatusCard({ store }: { store: SellerStore }) {
  const s = STATUS[store.status];
  return (
    <Card title="Store status" aside={<Badge variant={s.variant}>{s.label}</Badge>}>
      <div className="flex flex-col gap-3 type-body-s text-text-secondary">
        {store.status === "PENDING" && (
          <>
            <p>
              We're reviewing {store.name}
              {store.submittedAt ? `, submitted on ${formatDate(store.submittedAt)}` : ""}. Review takes 1–2 business days and
              we'll email you when it's done.
            </p>
            <p>You can add products meanwhile. They go live once your store is approved.</p>
          </>
        )}
        {store.status === "APPROVED" && (
          <p>
            {store.approvedAt ? `Open since ${formatDate(store.approvedAt)}. ` : ""}Shoppers can find your store and buy your
            products.
          </p>
        )}
        {store.status === "CHANGES_REQUESTED" && (
          <>
            {store.review?.note && <Note label="From our review team">{store.review.note}</Note>}
            <p>Fix what's asked in the steps to open your store, then submit again. Your store stays hidden until then.</p>
          </>
        )}
        {store.status === "REJECTED" && (
          <>
            {store.review?.note && <Note label="From our review team">{store.review.note}</Note>}
            <p>
              This decision is final, so your settings can't be changed. If you think it's a mistake,{" "}
              <Link to="/info/contact" className="underline">
                contact us
              </Link>
              .
            </p>
          </>
        )}
        {store.status === "SUSPENDED" && (
          <>
            {store.suspension?.reason && <Note label="Reason">{store.suspension.reason}</Note>}
            <p>
              {store.suspension?.until ? `Your store is hidden from shoppers until ${formatDate(store.suspension.until)}. ` : "Your store is hidden from shoppers. "}
              You can still ship orders that are already paid, but settings can't be changed until then.
            </p>
            <p>
              Questions?{" "}
              <Link to="/info/contact" className="underline">
                Contact us
              </Link>
              .
            </p>
          </>
        )}
      </div>
      {store.status === "APPROVED" && (
        <ButtonLink to={`/stores/${store.slug}`} variant="outline" size="m" icon="store" className="w-full">
          View your store
        </ButtonLink>
      )}
      {store.status === "CHANGES_REQUESTED" && (
        <ButtonLink to="/seller/onboarding" variant="primary" size="m" trailingIcon="arrow-right" className="w-full">
          Fix and resubmit
        </ButtonLink>
      )}
    </Card>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-6">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-36 rounded-xl xl:col-start-2 xl:row-start-1" />
      <div className="flex flex-col gap-5 xl:col-start-1 xl:row-start-1">
        <Skeleton className="h-130 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    </div>
  );
}
