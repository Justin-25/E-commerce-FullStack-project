import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiError } from "@/api/client";
import { mayUse } from "@/auth/adminRoles";
import { useMe } from "@/auth/session";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";
import { AttentionRow } from "@/pages/seller/parts/AttentionRow";
import { ALL, auditHref } from "../audit/auditState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { DecisionModal } from "../parts/DecisionModal";
import { checkReason, REASON_MAX } from "../parts/reason";
import { MissingRecord, NoteQuote, RowsCard } from "../parts/Records";
import { storeHref } from "../stores/storesState";
import { useListing, useListingActions } from "./moderationApi";
import { aiPanel, listingStatus, openTitle, ownWarning, removedText, reportLook, splitReports, storeSince, suspendedNow, suspendedText, warnEffect, warningsText, type AiPanel, type Listing } from "./moderationState";

/** One listing (Figma's right column). `onNext`: after the result of a decision that took it out of its queue. */
export function ListingDetail({ productId, onNext }: { productId: string; onNext: () => void }) {
  const query = useListing(productId);
  if (query.data) return <Detail listing={query.data} onNext={onNext} />;
  if (query.isError) {
    // 400: the address isn't an id at all.
    const missing = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 400);
    if (missing) return <MissingRecord title="We couldn't find this listing" message="The link may be wrong, or the seller deleted it." />;
    return <AdminLoadError error={query.error} what="this listing" onRetry={() => void query.refetch()} />;
  }
  return (
    <div aria-busy="true" className="flex min-w-0 flex-col gap-5">
      <p role="status" className="sr-only">
        Loading the listing…
      </p>
      <Skeleton className="h-62 rounded-xl" />
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

type Choice = "keep" | "remove" | "restore";
const TOO_SHORT = { remove: "Say why it's removed (10 characters or more; the seller is told)", keep: "Say why you're warning the seller (10 characters or more; the seller is told)" };

function Detail({ listing: l, onNext }: { listing: Listing; onNext: () => void }) {
  const actions = useListingActions(l.product.id);
  const { live } = listingStatus(l);
  const reports = splitReports(l.reports);
  const removed = removedText(l);
  const warning = ownWarning(l.store);

  // One reason: removing needs it, and so does a warning (Figma).
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [warn, setWarn] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  // `waiting`: it had something to decide when the Modal opened, so afterwards it has left its queue. `store`: to tell
  // whether this decision is what suspended it.
  const [choice, setChoice] = useState<{ what: Choice; open: boolean; waiting: boolean; store: Listing["store"] } | null>(null);
  const text = reason.trim();

  const choose = (what: Choice) => {
    const problem = what === "remove" || (what === "keep" && warn) ? checkReason(reason, TOO_SHORT[what]) : undefined;
    setError(problem);
    if (problem) return reasonRef.current?.focus();
    setChoice({ what, open: true, waiting: l.canKeep, store: l.store });
  };
  const close = () => setChoice((c) => c && { ...c, open: false });
  const shared = {
    refusedTitle: "This listing has moved on",
    onRefused: actions.refused,
    onInvalid: (err: ApiError) => {
      const message = err.field("reason") ?? err.field("warning");
      if (message === undefined) return false;
      // Back to the form: the field that's wrong is there.
      setError(message);
      close();
      return true;
    },
    onClose: (decided: boolean) => {
      close();
      if (!decided) return;
      setReason("");
      setWarn(false);
      setWithdraw(false);
      if (choice?.waiting) onNext();
      else document.getElementById("main")?.focus();
    }
  };
  const open = (what: Choice) => choice?.what === what && choice.open;
  const before = choice?.store ?? l.store;

  return (
    <article aria-labelledby="listing" className="flex min-w-0 flex-col gap-5">
      <ListingCard listing={l} />

      {removed && (
        <Alert tone="warning" title={removed.title}>
          {removed.reason && <p className="break-words">{removed.reason}</p>}
          <p>Shoppers can't see it, and the seller can't change it. Orders already placed weren't affected.</p>
        </Alert>
      )}

      <AiCheck panel={aiPanel(l)} />

      <RowsCard
        title={openTitle(reports.open)}
        aside={
          <ButtonLink to={auditHref({ ...ALL, target: l.product.id })} variant="ghost" size="s" icon="clock">
            Open its audit log
          </ButtonLink>
        }
      >
        {reports.open.length === 0 ? (
          <AttentionRow icon="circle-check" tone="ok" title="Nothing is waiting for a decision" detail={reports.decided.length > 0 ? "Earlier reports are below." : "Nobody has reported this listing."} />
        ) : (
          reports.open.map((r) => <AttentionRow key={r.id} {...reportLook(r, live)} />)
        )}
      </RowsCard>
      {reports.decided.length > 0 && (
        <RowsCard title="Decided before">
          {reports.decided.map((r) => (
            <AttentionRow key={r.id} {...reportLook(r, live)} />
          ))}
        </RowsCard>
      )}

      {l.canRemove && (
        <>
          <TextAreaField
            ref={reasonRef}
            label="Reason (the seller sees it)"
            helper={l.canKeep ? "Needed to remove it; with a warning, also the warning's reason." : "Needed to remove it."}
            value={reason}
            error={error}
            maxLength={REASON_MAX}
            onChange={(e) => {
              setReason(e.target.value);
              setError(undefined);
            }}
          />
          <Checkbox
            label="Warn the seller"
            description="A 2nd warning within 90 days suspends the store for 7 days."
            checked={warn}
            onChange={(e) => {
              setWarn(e.target.checked);
              setError(undefined);
            }}
          />
        </>
      )}
      {/* Figma: Remove on the left, Keep on the right; phones put Keep on top. */}
      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        {l.canKeep && (
          <Button variant="secondary" icon="check" onClick={() => choose("keep")}>
            Keep listing
          </Button>
        )}
        {l.canRemove && (
          <Button variant="danger" icon="trash" onClick={() => choose("remove")} className="sm:mr-auto">
            Remove listing
          </Button>
        )}
        {l.canRestore && (
          <Button variant="secondary" icon="rotate-ccw" onClick={() => choose("restore")} className="sm:mr-auto">
            Restore listing
          </Button>
        )}
      </div>

      <DecisionModal
        {...shared}
        open={open("remove")}
        size="l"
        tone="danger"
        icon={null}
        title="Remove this listing?"
        description={`“${l.product.title}” is hidden from shoppers, and the seller can't change it. Orders already placed aren't affected. The seller gets an email with your reason.`}
        confirmLabel="Remove listing"
        cancelLabel="Go back"
        why="remove this listing"
        run={() => actions.remove(text, warn)}
        done={(r) => ({ title: "The listing is removed", message: `Shoppers can't see it any more, and the seller was emailed your reason.${suspendedNow(before, r.store)}` })}
      >
        {warn && <WarnNote store={before} />}
        <NoteQuote label="Your reason" note={text} />
      </DecisionModal>
      <DecisionModal
        {...shared}
        open={open("keep")}
        size="l"
        icon="check"
        title="Keep this listing?"
        description={`“${l.product.title}” stays as it is, and what was reported is closed. ${warn ? "The seller gets an email with your reason." : `The seller isn't told.${text ? " Your reason isn't sent: that needs “Warn the seller”." : ""}`}`}
        confirmLabel="Keep listing"
        cancelLabel="Go back"
        why="keep this listing"
        run={() => actions.keep(warn ? text : null)}
        done={(r) => ({ title: "The listing stays", message: `${warn ? `${r.store.name} was emailed the warning.` : "Its reports are closed."}${suspendedNow(before, r.store)}` })}
      >
        {warn && (
          <>
            <WarnNote store={before} />
            <NoteQuote label="Your reason" note={text} />
          </>
        )}
      </DecisionModal>
      <DecisionModal
        {...shared}
        open={open("restore")}
        size="l"
        icon="rotate-ccw"
        title="Restore this listing?"
        description={`“${l.product.title}” comes back as inactive: the seller turns it on in Seller Center. They get an email.`}
        confirmLabel="Restore listing"
        cancelLabel="Go back"
        why="restore this listing"
        run={() => actions.restore(withdraw)}
        done={(r) => ({
          title: "The listing is back",
          message: `It's inactive until the seller turns it on; they were emailed.${withdraw ? " The warning no longer counts." : ""}${before.suspendedForWarningsUntil && r.store.status === "APPROVED" ? ` ${r.store.name} is live again.` : ""}`
        })}
      >
        {warning && (
          <Checkbox
            label="Take back the warning given for it"
            description={`“${warning.reason}”${l.store.suspendedForWarningsUntil ? " If that leaves fewer than two within 90 days, the store is live again at once." : ""}`}
            checked={withdraw}
            onChange={(e) => setWithdraw(e.target.checked)}
          />
        )}
      </DecisionModal>
    </article>
  );
}

const WarnNote = ({ store }: { store: Listing["store"] }) => <Alert tone="warning">{warnEffect(store)}</Alert>;

const Line = ({ icon, className, children }: { icon: IconName; className: string; children: ReactNode }) => (
  <p className="flex items-start gap-1.5 type-body-s text-text-secondary">
    <Icon name={icon} size={16} className={cn("mt-0.5 shrink-0", className)} />
    <span className="min-w-0 break-words">{children}</span>
  </p>
);

/** Figma's preview: the photo, title, store, price, and the listing as shoppers see it (or its text, when they can't). */
function ListingCard({ listing: l }: { listing: Listing }) {
  const { product: p, store: s } = l;
  const roles = useMe().data?.adminRoles;
  const status = listingStatus(l);
  const since = storeSince(s);
  const warnings = warningsText(s);
  const suspended = suspendedText(s);
  return (
    <section aria-label="The listing" className={cn(CARD, "@container p-5 sm:p-6")}>
      <div className="flex flex-col gap-5 @min-[30rem]:flex-row">
        <div className="flex size-36 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg-muted text-icon-secondary @min-[30rem]:size-50">
          {p.imageUrl ? <img src={p.imageUrl} alt="The listing's cover photo" className={SQUARE_PHOTO} /> : <Icon name="package" size={40} />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <h2 id="listing" className="max-w-full type-heading-h3 break-words text-text-primary">
            {p.title}
          </h2>
          <Line icon="store" className="text-icon-secondary">
            {/* The store's page is Support's. */}
            {mayUse(roles, "SUPPORT") ? (
              <Link to={storeHref(s.id)} className="rounded-sm underline underline-offset-2">
                {s.name}
              </Link>
            ) : (
              s.name
            )}
            {since && ` · ${since}`}
          </Line>
          {warnings && (
            <Line icon="alert-triangle" className="text-icon-warning">
              {warnings}
            </Line>
          )}
          {suspended && (
            <Line icon="alert-triangle" className="text-icon-warning">
              {suspended}
            </Line>
          )}
          {p.priceCentavos !== null && <p className="type-price-l text-text-primary">{peso(p.priceCentavos)}</p>}
          <Badge variant={status.variant}>{status.label}</Badge>
          {status.live && (
            <a href={`/products/${p.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-sm type-label-s text-text-ai hover:underline">
              <Icon name="external-link" size={16} className="text-icon-ai" />
              Open listing as shoppers see it
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
      {/* Nobody can open it now, so its words are shown here. */}
      {!status.live && p.description && <p className="mt-5 max-h-60 overflow-y-auto border-t border-border-default pt-4 type-body-s break-words whitespace-pre-line text-text-primary">{p.description}</p>}
    </section>
  );
}

const AI_CARD = "rounded-xl border border-border-ai bg-bg-ai-subtle";

/** Vendora AI's latest check: Figma's whole panel when it opened a flag, one line on a listing only shoppers reported. */
function AiCheck({ panel: p }: { panel: AiPanel }) {
  if (p.kind === "none" || !p.flagged) {
    const title = p.kind === "none" ? p.title : `Vendora AI check · ${p.risk.toLowerCase()} · ${p.reason}`;
    const detail = p.kind === "none" ? p.detail : [p.note, `Checked ${p.checked}`, p.changed].filter(Boolean).join(" · ");
    return (
      <ul aria-label="Vendora AI check" className={cn(AI_CARD, "px-5 py-1")}>
        <AttentionRow icon="sparkles" tone="ai" title={title} detail={detail}>
          <Badge variant="ai">AI</Badge>
        </AttentionRow>
      </ul>
    );
  }
  return (
    <section aria-labelledby="ai-check" className={cn(AI_CARD, "flex flex-col gap-3 p-5")}>
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-ai text-icon-inverse">
          <Icon name="sparkles" size={18} />
        </span>
        <h3 id="ai-check" className="grow type-heading-h5 whitespace-nowrap text-text-primary">
          Vendora AI check
        </h3>
        <Badge variant={p.risky && p.risk !== "No score" ? "deal" : "neutral"}>{p.risk === "No score" ? p.risk : `${p.risk} / 100`}</Badge>
        <Badge>{p.reason}</Badge>
      </div>
      {p.note && <p className="type-body-m break-words text-text-primary">{p.note}</p>}
      {p.quotes.length > 0 && (
        <>
          <p className="type-label-s text-text-secondary">Words in the listing</p>
          <ul className="flex flex-wrap gap-2">
            {p.quotes.map((q) => (
              <li key={q} className="max-w-full rounded-[18px] bg-bg-page px-3.5 py-2 type-label-m break-words text-text-ai inset-ring inset-ring-border-ai">
                “{q}”
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="flex items-start gap-1.5 type-body-xs text-text-secondary">
        <Icon name="info" size={12} className="mt-0.5 shrink-0 text-icon-secondary" />
        <span>
          {p.changed && `${p.changed} `}Checked {p.checked} · Vendora AI can make mistakes: a person decides.
        </span>
      </p>
    </section>
  );
}
