import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatMonth, formatWhen } from "@/lib/time";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";
import { AttentionRow } from "@/pages/seller/parts/AttentionRow";
import { ALL, auditHref } from "../audit/auditState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { useBackTo } from "../parts/backTo";
import { DecisionModal } from "../parts/DecisionModal";
import { ReasonModal } from "../parts/ReasonModal";
import { FactList, MissingRecord, RowsCard } from "../parts/Records";
import { useUser, useUserActions } from "./usersApi";
import {
  accountLine,
  activityDetail,
  activityLook,
  reactivateText,
  resetText,
  roleBadge,
  storeLink,
  suspendedTitle,
  suspendText,
  userFacts,
  userHistoryLook,
  USERS_PATH,
  userStatus,
  type AdminUser
} from "./usersState";

/**
 * /admin/users/:id (Figma "User Detail — Desktop", Support only): one account, its security activity and what admins
 * did with it, and Support's three decisions: suspend (at once, and a live store goes down with it), reactivate, and
 * the first half of a two-step reset (the owner confirms it from their email). Admin accounts are only shown.
 */
export default function UserPage() {
  const { id = "" } = useParams();
  const user = useUser(id);
  const back = useBackTo(USERS_PATH);
  return (
    <>
      <PageActions>
        <ButtonLink to={back} variant="ghost" size="m" icon="chevron-left">
          Back to users
        </ButtonLink>
      </PageActions>
      {user.data ? <Detail key={id} user={user.data} /> : user.isError ? <Failed error={user.error} onRetry={() => void user.refetch()} /> : <Loading />}
    </>
  );
}

function Failed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  // 400: the address isn't an id at all.
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
  if (missing) return <MissingRecord title="We couldn't find this account" message="The link may be wrong, or its owner deleted the account." back={{ label: "See all users", to: USERS_PATH }} />;
  return <AdminLoadError error={error} what="this account" onRetry={onRetry} />;
}

type Choice = "suspend" | "reactivate" | "reset";

function Detail({ user: u }: { user: AdminUser }) {
  const actions = useUserActions(u.id);
  // `n`: a fresh form each time a Modal opens.
  const [choice, setChoice] = useState<{ what: Choice; open: boolean; n: number } | null>(null);
  const choose = (what: Choice) => setChoice((c) => ({ what, open: true, n: (c?.n ?? 0) + 1 }));
  const shared = { open: choice?.open ?? false, onClose: () => setChoice((c) => c && { ...c, open: false }), onRefused: actions.refused };

  return (
    <>
      {u.suspended && (
        <Alert tone="warning" title={suspendedTitle(u.suspended)}>
          {u.suspended.reason && <p className="break-words">{u.suspended.reason}</p>}
          <p>They can't sign in{u.store?.suspendedWithAccount ? ", and their store is hidden from shoppers" : ""}.</p>
        </Alert>
      )}
      {u.twoFactorReset && (
        <Alert tone="info" title="Waiting for them to confirm the two-step reset">
          {resetText(u.twoFactorReset)}
        </Alert>
      )}
      <Account user={u} onChoose={choose} />
      <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <Activity user={u} />
        <History user={u} />
      </div>

      {choice?.what === "suspend" && (
        <ReasonModal
          key={choice.n}
          {...shared}
          size="l"
          tone="danger"
          icon={null}
          title={`Suspend ${u.name}'s account?`}
          description={suspendText(u)}
          confirmLabel="Suspend account"
          cancelLabel="Go back"
          why="suspend this account"
          field={{
            name: "reason",
            label: "Reason (they get it by email)",
            helper: u.store?.status === "APPROVED" ? "Reactivating the account later brings the store back too." : undefined,
            tooShort: "Say why (10 characters or more; the person is told)"
          }}
          run={actions.suspend}
          done={(r) => ({ title: "The account is suspended", message: `${r.name} was signed out everywhere and emailed the reason.${r.store?.suspendedWithAccount ? ` ${r.store.name} is hidden from shoppers.` : ""}` })}
          refusedTitle="We didn't suspend the account"
        />
      )}
      {choice?.what === "reactivate" && (
        <DecisionModal
          key={choice.n}
          {...shared}
          icon="check"
          title={`Reactivate ${u.name}'s account?`}
          description={reactivateText(u)}
          confirmLabel="Reactivate account"
          why="reactivate this account"
          run={actions.reactivate}
          done={(r) => ({ title: "The account is active again", message: `${r.name} was emailed, and can sign in now.${r.store?.status === "APPROVED" ? ` ${r.store.name} is open to shoppers.` : ""}` })}
          refusedTitle="We didn't reactivate the account"
        />
      )}
      {choice?.what === "reset" && (
        <ReasonModal
          key={choice.n}
          {...shared}
          size="l"
          icon={null}
          title="Reset two-step verification?"
          description={`Only for someone who lost their authenticator app and backup codes, after you've checked who they are. They get an email: nothing changes until they confirm it (24 hours).${u.twoFactorReset ? " The link sent before stops working." : ""}`}
          confirmLabel="Send reset link"
          why="send a two-step reset link"
          field={{ name: "identityCheck", label: "How did you check who they are?", helper: "Recorded in the audit log.", tooShort: "Write how you checked who they are (10 characters or more)" }}
          run={actions.resetTwoStep}
          done={(r) => ({ title: "Reset link sent", message: `It went to ${r.email} and works for 24 hours. Two-step verification stays on until they confirm.` })}
          refusedTitle="We didn't send the link"
        />
      )}
    </>
  );
}

function Account({ user: u, onChoose }: { user: AdminUser; onChoose: (what: Choice) => void }) {
  const [role, status] = [roleBadge(u.role), userStatus(u)];
  const { security, activity } = userFacts(u);
  const store = u.store && storeLink(u.store);
  const [orders, ...rest] = activity;
  return (
    <section aria-labelledby="account" className={cn(CARD, "@container flex flex-col gap-4 p-5 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={u.name} size="l" tone={u.role === "SELLER" ? "accent" : u.role === "ADMIN" ? "ai" : "muted"} />
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <h2 id="account" className="type-heading-h3 break-words text-text-primary lg:type-heading-h2">
            {u.name}
          </h2>
          <p className="type-body-s break-words text-text-secondary">
            {u.email} · {accountLine(u, formatMonth(u.joinedAt))}
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant={role.variant}>{role.label}</Badge>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-2.5 border-t border-border-default pt-4 @min-[40rem]:grid-cols-2">
        <FactList facts={security} />
        <FactList
          facts={[
            orders!,
            {
              label: "Store",
              value:
                u.store && store ? (
                  <>
                    {store.to ? (
                      <Link to={store.to} className="rounded-sm underline underline-offset-2">
                        {u.store.name}
                      </Link>
                    ) : (
                      u.store.name
                    )}{" "}
                    · {store.text}
                  </>
                ) : (
                  "None"
                )
            },
            ...rest
          ]}
        />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {u.role === "ADMIN" ? (
          <p className="type-body-xs text-text-secondary">Admin accounts are only changed by a command on the server, so one admin can't lock out another.</p>
        ) : (
          <>
            {u.canSuspend && (
              <Button variant="danger" icon="x" onClick={() => onChoose("suspend")}>
                Suspend account
              </Button>
            )}
            {u.canReactivate && (
              <Button variant="secondary" icon="check" onClick={() => onChoose("reactivate")}>
                Reactivate account
              </Button>
            )}
            {u.canResetTwoFactor && (
              <Button variant="outline" icon="shield-check" onClick={() => onChoose("reset")}>
                Reset two-step verification
              </Button>
            )}
            <p className="type-body-xs text-text-secondary sm:ml-auto">Locks after wrong passwords end by themselves in 15 minutes.</p>
          </>
        )}
      </div>
    </section>
  );
}

/** Figma "Security activity": the last 20 sign-ins and security changes, newest first. */
function Activity({ user: u }: { user: AdminUser }) {
  return (
    <RowsCard title="Security activity">
      {u.securityActivity.length === 0 ? (
        <AttentionRow icon="clock" tone="info" title="Nothing yet" detail="Sign-ins and security changes show here." />
      ) : (
        u.securityActivity.map((e, i) => {
          const look = activityLook(e.type);
          return <AttentionRow key={`${e.at}-${i}`} icon={look.icon} tone={look.tone} title={look.title} detail={activityDetail(e)} />;
        })
      )}
    </RowsCard>
  );
}

/** Figma "Admin history": the audit log about this account, newest first. */
function History({ user: u }: { user: AdminUser }) {
  return (
    <RowsCard
      title="Admin history"
      aside={
        <ButtonLink to={auditHref({ ...ALL, target: u.id })} variant="ghost" size="s" icon="clock">
          Open the audit log
        </ButtonLink>
      }
    >
      {u.history.length === 0 ? (
        <AttentionRow icon="clock" tone="info" title="Nothing yet" detail="What admins do with this account is recorded here." />
      ) : (
        u.history.map((h, i) => {
          const look = userHistoryLook(h);
          return (
            <AttentionRow
              key={`${h.at}-${i}`}
              icon={look.icon}
              tone="info"
              title={look.title}
              detail={
                <>
                  {h.by} · {formatWhen(h.at)}
                  {look.note && <span className="block">“{look.note}”</span>}
                </>
              }
            />
          );
        })
      )}
    </RowsCard>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4 lg:gap-6">
      <p role="status" className="sr-only">
        Loading the account…
      </p>
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}
