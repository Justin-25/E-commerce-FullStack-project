import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";
import { ALL, auditHref } from "../audit/auditState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { useBackTo } from "../parts/backTo";
import { DecisionModal } from "../parts/DecisionModal";
import { ReasonModal } from "../parts/ReasonModal";
import { FactList, MissingRecord } from "../parts/Records";
import { userHref } from "../users/usersState";
import { useAdminStore, useStoreActions } from "./storesApi";
import { addressHelper, checkName, NAME_MAX, storeFacts, storeLine, STORES_PATH, storeStatus, suspensionText, type AdminStore } from "./storesState";

/**
 * /admin/stores/:id (Figma "Store Detail — Desktop", Support only): one live or suspended store and Support's
 * decisions: suspend it (paid orders still ship), reactivate it (unless it went down with its owner's account: then the
 * account is what to reactivate) and rename it (the old address keeps working).
 */
export default function StorePage() {
  const { id = "" } = useParams();
  const store = useAdminStore(id);
  const back = useBackTo(STORES_PATH);
  return (
    <>
      <PageActions>
        <ButtonLink to={back} variant="ghost" size="m" icon="chevron-left">
          Back to stores
        </ButtonLink>
      </PageActions>
      {store.data ? <Detail key={id} store={store.data} /> : store.isError ? <Failed error={store.error} onRetry={() => void store.refetch()} /> : <Loading />}
    </>
  );
}

function Failed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  // 400: the address isn't an id at all.
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
  if (missing) return <MissingRecord title="We couldn't find this store" message="The link may be wrong, or the store isn't approved yet (applications are on Seller approvals)." back={{ label: "See all stores", to: STORES_PATH }} />;
  return <AdminLoadError error={error} what="this store" onRetry={onRetry} />;
}

type Choice = "suspend" | "reactivate" | "rename";

function Detail({ store: s }: { store: AdminStore }) {
  const actions = useStoreActions(s.id);
  // `n`: a fresh form each time a Modal opens.
  const [choice, setChoice] = useState<{ what: Choice; open: boolean; n: number } | null>(null);
  const choose = (what: Choice) => setChoice((c) => ({ what, open: true, n: (c?.n ?? 0) + 1 }));
  const shared = { open: choice?.open ?? false, onClose: () => setChoice((c) => c && { ...c, open: false }), onRefused: actions.refused };
  const down = suspensionText(s);

  return (
    <>
      {down && (
        <Alert
          tone="warning"
          title={down.title}
          action={
            s.suspension?.cause === "ACCOUNT" && (
              <ButtonLink to={userHref(s.owner.id)} variant="outline" size="s">
                Open the account
              </ButtonLink>
            )
          }
        >
          {down.reason && <p className="break-words">{down.reason}</p>}
          <p>{down.message}</p>
        </Alert>
      )}
      <StoreCard store={s} onChoose={choose} />

      {choice?.what === "suspend" && (
        <ReasonModal
          key={choice.n}
          {...shared}
          size="l"
          tone="danger"
          icon={null}
          title={`Suspend ${s.name}?`}
          description="Shoppers can't see it, the seller can't change anything, and payouts are paused. Orders already paid still have to be shipped; late ones are cancelled and refunded."
          confirmLabel="Suspend store"
          cancelLabel="Go back"
          why="suspend this store"
          field={{ name: "reason", label: "Reason (the seller gets it by email)", helper: "They also see it in Seller Center.", tooShort: "Say why (10 characters or more; the seller is told)" }}
          run={actions.suspend}
          done={(r) => ({ title: "The store is suspended", message: `${r.name} is hidden from shoppers, and the seller was emailed the reason.` })}
          refusedTitle="We didn't suspend the store"
        />
      )}
      {choice?.what === "reactivate" && (
        <DecisionModal
          key={choice.n}
          {...shared}
          icon="check"
          title={`Reactivate ${s.name}?`}
          description="Shoppers can find it again right away, and payouts are back on schedule. The seller gets an email."
          confirmLabel="Reactivate store"
          why="reactivate this store"
          run={actions.reactivate}
          done={(r) => ({ title: "The store is live again", message: `Shoppers can find ${r.name}, and the seller was emailed.` })}
          refusedTitle="We didn't reactivate the store"
        />
      )}
      {choice?.what === "rename" && <RenameModal key={choice.n} {...shared} store={s} rename={actions.rename} />}
    </>
  );
}

/** Figma "Rename Store Modal": the sellers' own name rules; the new address shows while typing. */
function RenameModal({ store: s, rename, ...shared }: { store: AdminStore; rename: (name: string) => Promise<AdminStore>; open: boolean; onClose: () => void; onRefused: () => void }) {
  const [name, setName] = useState(s.name);
  const [error, setError] = useState<string>();
  return (
    <DecisionModal
      {...shared}
      size="l"
      icon={null}
      title={`Rename ${s.name}`}
      description="Links to the old address keep working, and no other store can take the old name. The seller is emailed."
      confirmLabel="Rename store"
      why="rename this store"
      check={() => {
        const problem = checkName(name, s.name);
        setError(problem);
        return !problem;
      }}
      run={() => rename(name.trim())}
      done={(r) => ({ title: `The store is now ${r.name}`, message: `Its address is ${window.location.host}/stores/${r.slug}. The seller was emailed.` })}
      refusedTitle="We didn't rename the store"
      onInvalid={(err) => {
        const message = err.field("name");
        if (message) setError(message);
        return message !== undefined;
      }}
    >
      <FormField
        label="New store name"
        helper={<span className="break-all">{addressHelper(name, s.slug, window.location.host)}</span>}
        value={name}
        error={error}
        maxLength={NAME_MAX}
        autoComplete="off"
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
      />
    </DecisionModal>
  );
}

function StoreCard({ store: s, onChoose }: { store: AdminStore; onChoose: (what: Choice) => void }) {
  const status = storeStatus({ status: s.status, cause: s.suspension?.cause ?? null });
  const { owner, numbers } = storeFacts(s);
  const address = `${window.location.host}/stores/${s.slug}`;
  return (
    <section aria-labelledby="store" className={cn(CARD, "@container flex flex-col gap-4 p-5 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={s.name} src={s.logoUrl} size="l" tone="muted" />
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <h2 id="store" className="type-heading-h3 break-words text-text-primary lg:type-heading-h2">
            {s.name}
          </h2>
          <p className="type-body-s break-words text-text-secondary">
            {/* Shoppers' page of the store; a suspended one isn't there for anyone, so it's only text. */}
            {s.status === "APPROVED" ? (
              <a href={`/stores/${s.slug}`} target="_blank" rel="noreferrer" className="rounded-sm underline underline-offset-2">
                {address}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              address
            )}
            {storeLine(s) && ` · ${storeLine(s)}`}
          </p>
        </div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      <div className="grid gap-x-8 gap-y-2.5 border-t border-border-default pt-4 @min-[40rem]:grid-cols-2">
        <FactList
          facts={[
            {
              label: "Owner",
              value: (
                <>
                  <Link to={userHref(s.owner.id)} className="rounded-sm underline underline-offset-2">
                    {s.owner.name}
                  </Link>{" "}
                  · {s.owner.status === "ACTIVE" ? "active" : "suspended"}
                </>
              )
            },
            ...owner
          ]}
        />
        <FactList facts={numbers} />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {s.canSuspend && (
          <Button variant="danger" icon="x" onClick={() => onChoose("suspend")}>
            Suspend store
          </Button>
        )}
        {s.canReactivate && (
          <Button variant="secondary" icon="check" onClick={() => onChoose("reactivate")}>
            Reactivate store
          </Button>
        )}
        <Button variant="outline" icon="pencil" onClick={() => onChoose("rename")}>
          Rename store
        </Button>
        <ButtonLink to={auditHref({ ...ALL, target: s.id })} variant="ghost" icon="clock" className="sm:ml-auto">
          Open its audit log
        </ButtonLink>
      </div>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the store…
      </p>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
