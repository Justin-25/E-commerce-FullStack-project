import { useId, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/api/client";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { cn } from "@/lib/cn";
import { formatDayTime, formatWhen } from "@/lib/time";
import { problem } from "@/pages/account/security/securityApi";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";
import { AttentionRow } from "@/pages/seller/parts/AttentionRow";
import { AdminLoadError } from "../parts/AdminLoadError";
import { DecisionModal } from "../parts/DecisionModal";
import { useApplication, useApprovalActions } from "./approvalsApi";
import { accountText, applicationStatus, businessText, checksBadge, checkNote, decidedText, documentDetail, documentName, facts, historyLook, NOTE_MAX, type Application } from "./approvalsState";

/** One application (Figma's right column). `onDecided`: after the result of a decision was read. */
export function ApplicationDetail({ storeId, onDecided }: { storeId: string; onDecided: () => void }) {
  const query = useApplication(storeId);
  if (query.data) return <Detail application={query.data} onDecided={onDecided} />;
  if (query.isError) {
    // 400: the address isn't an id at all.
    const missing = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 400);
    if (missing) {
      return (
        <section aria-labelledby="no-application" className={cn(CARD, "flex flex-col items-center gap-2 px-6 py-12 text-center")}>
          <h2 id="no-application" className="type-heading-h4 text-text-primary">
            We couldn't find this application
          </h2>
          <p className="type-body-s text-text-secondary">The link may be wrong, or the seller hasn't submitted it yet.</p>
        </section>
      );
    }
    return <AdminLoadError error={query.error} what="this application" onRetry={() => void query.refetch()} />;
  }
  return (
    <div aria-busy="true" className="flex min-w-0 flex-col gap-5">
      <p role="status" className="sr-only">
        Loading the application…
      </p>
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}

type Choice = "approve" | "changes" | "reject";

function Detail({ application: a, onDecided }: { application: Application; onDecided: () => void }) {
  const actions = useApprovalActions();
  const status = applicationStatus(a.status);
  const decided = decidedText(a);
  const checks = checksBadge(a.checks.filter((c) => c.passed).length, a.checks.length);

  // One note: Ask for changes and Reject need it, Approve may carry it. Reject shows it in its Modal (Figma).
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string>();
  const [choice, setChoice] = useState<Choice | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const type = (value: string) => {
    setNote(value);
    setNoteError(undefined);
  };
  const validNote = (required: boolean) => {
    const error = checkNote(note, required);
    setNoteError(error);
    return !error;
  };
  const choose = (next: Choice) => {
    if (next === "reject") {
      setNoteError(undefined);
      setChoice(next);
    } else if (validNote(next === "changes")) setChoice(next);
    else noteRef.current?.focus();
  };
  const shared = {
    refusedTitle: "That application has moved on",
    onRefused: () => actions.refused(a.storeId),
    onInvalid: (err: ApiError) => {
      const message = err.field("note");
      if (message) setNoteError(message);
      return message !== undefined;
    },
    onClose: (done: boolean) => {
      setChoice(null);
      if (done) onDecided();
    }
  };
  const text = note.trim();

  return (
    <article aria-labelledby="applicant" className="flex min-w-0 flex-col gap-5">
      <section aria-label="The applicant" className={cn(CARD, "@container flex flex-col gap-4 p-5 sm:p-6")}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Avatar name={a.name} src={a.logoUrl} size="l" tone="accent" />
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            <h2 id="applicant" className="type-heading-h3 break-words text-text-primary lg:type-heading-h2">
              {a.name}
            </h2>
            <p className="type-body-s text-text-secondary">
              {[businessText(a.business.type), a.category?.name, a.shipsFrom && `ships from ${a.shipsFrom}`, a.submittedAt && `submitted ${formatDayTime(a.submittedAt)}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        {a.description && <p className="type-body-s break-words whitespace-pre-line text-text-primary">{a.description}</p>}
        <Facts application={a} onShowTin={() => actions.showTin(a.storeId)} />
      </section>

      {decided && (
        <Alert tone="info" title={decided}>
          {a.review?.note && <>Note to the seller: “{a.review.note}”</>}
        </Alert>
      )}

      <RowsCard title="Checks" aside={<Badge variant={checks.variant}>{checks.label} passed</Badge>}>
        {a.checks.map((c) => (
          <AttentionRow key={c.key} icon={c.passed ? "circle-check" : "circle-x"} tone={c.passed ? "ok" : "danger"} title={c.label} detail={c.passed ? undefined : "Missing"} />
        ))}
      </RowsCard>

      <Documents application={a} link={(documentId) => actions.documentLink(a.storeId, documentId)} />

      {a.canReview && (
        <>
          <TextAreaField
            ref={noteRef}
            label="Note to the seller"
            placeholder="e.g. Please upload a clearer photo of your ID"
            helper="Needed to ask for changes or reject (the seller sees it); optional when approving"
            value={note}
            onChange={(e) => type(e.target.value)}
            error={choice === "reject" ? undefined : noteError}
            maxLength={NOTE_MAX}
          />
          {/* Figma: Reject and Ask for changes on the left, Approve on the right; phones put Approve on top. */}
          <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-between">
            <Button variant="secondary" icon="check" onClick={() => choose("approve")}>
              Approve seller
            </Button>
            <div className="flex flex-col gap-3 sm:flex-row-reverse">
              <Button variant="outline" icon="message" onClick={() => choose("changes")}>
                Ask for changes
              </Button>
              <Button variant="danger" icon="x" onClick={() => choose("reject")}>
                Reject
              </Button>
            </div>
          </div>
        </>
      )}

      <History application={a} />

      {/* Outside `canReview`: a decision's result shows after the application has stopped waiting. */}
      <DecisionModal
        {...shared}
        open={choice === "approve"}
        title={`Approve ${a.name}?`}
        description={`The store opens to shoppers right away${a.payoutAccount ? `, and payouts go to ${accountText(a.payoutAccount)} (${a.payoutAccount.accountName})` : ""}. The seller gets an email${text ? " with your note" : ""}.`}
        icon="badge-check"
        confirmLabel="Approve seller"
        why="approve this seller"
        run={() => actions.approve(a.storeId, text)}
        done={(r) => ({ title: `${r.name} is open`, message: "The seller was emailed, and shoppers can find the store now." })}
      >
        {text && <NoteQuote note={text} />}
      </DecisionModal>
      <DecisionModal
        {...shared}
        open={choice === "changes"}
        title={`Ask ${a.name} for changes?`}
        description="The seller gets an email with your note. They can edit the application and submit it again; then it comes back to Waiting."
        icon="message"
        confirmLabel="Ask for changes"
        why="ask for changes"
        run={() => actions.requestChanges(a.storeId, text)}
        done={(r) => ({ title: "Changes requested", message: `${r.name} was emailed your note. The application is under Changes requested until they submit again.` })}
      >
        <NoteQuote note={text} />
      </DecisionModal>
      <DecisionModal
        {...shared}
        open={choice === "reject"}
        size="l"
        tone="danger"
        icon={null}
        title={`Reject ${a.name}?`}
        description="This is final: the seller can't edit or submit this store again. They get an email with your note. To let them fix something, use Ask for changes instead."
        confirmLabel="Reject application"
        cancelLabel="Go back"
        why="reject this application"
        check={() => validNote(true)}
        run={() => actions.reject(a.storeId, text)}
        done={(r) => ({ title: "Application rejected", message: `${r.name} was emailed your note.` })}
      >
        <TextAreaField label="Note to the seller" rows={3} value={note} onChange={(e) => type(e.target.value)} error={noteError} maxLength={NOTE_MAX} />
      </DecisionModal>
    </article>
  );
}

function NoteQuote({ note }: { note: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-bg-subtle px-4 py-3">
      <p className="type-label-xs text-text-secondary">Your note</p>
      <p className="max-h-40 overflow-y-auto type-body-s break-words whitespace-pre-line text-text-primary">{note}</p>
    </div>
  );
}

/** Figma's facts in two columns, with "Show TIN": the full number comes from the API only when asked for (it's logged). */
function Facts({ application: a, onShowTin }: { application: Application; onShowTin: () => Promise<string> }) {
  const [tin, setTin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { business, owner } = facts(a);
  const toggle = () => {
    if (tin) return setTin(null);
    if (busy) return;
    setBusy(true);
    setFailed(null);
    onShowTin()
      .then(setTin)
      .catch((err: unknown) => setFailed(problem(err)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid gap-x-8 gap-y-2.5 border-t border-border-default pt-4 @min-[40rem]:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-2.5">
        <FactList facts={business} />
        <div className="flex items-center gap-2">
          <span className="flex-1 type-body-s text-text-secondary">TIN</span>
          <span aria-live="polite" className="type-label-m text-text-primary">
            {tin ?? a.business.tinMasked ?? "Not given"}
          </span>
          {a.business.tinMasked && (
            <Button variant="ghost" size="s" icon={tin ? "eye-off" : "eye"} aria-busy={busy || undefined} onClick={toggle}>
              {tin ? "Hide TIN" : "Show TIN"}
            </Button>
          )}
        </div>
        {failed && (
          <p role="alert" className="type-body-xs text-text-danger">
            We couldn't show the TIN. {failed}
          </p>
        )}
      </div>
      <FactList facts={owner} />
    </div>
  );
}

function FactList({ facts }: { facts: { label: string; value: string }[] }) {
  return (
    <dl className="flex min-w-0 flex-col gap-2.5">
      {facts.map((f) => (
        <div key={f.label} className="flex items-baseline justify-between gap-4">
          <dt className="shrink-0 type-body-s text-text-secondary">{f.label}</dt>
          <dd className="min-w-0 text-right type-label-m break-words text-text-primary">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RowsCard({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "flex flex-col px-5 py-2 sm:px-6")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2.5 pb-1">
        <h3 id={titleId} className="type-heading-h4 text-text-primary">
          {title}
        </h3>
        {aside}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

/**
 * The ID and business papers: "Open" asks the API for a private link that works for 5 minutes (it's logged) and shows
 * the file in a new tab. The tab opens on the click itself and gets its address when the link arrives: a tab opened
 * later, by the answer, is what pop-up blockers stop.
 */
function Documents({ application: a, link }: { application: Application; link: (documentId: string) => Promise<string> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ name: string; message: string } | null>(null);
  const open = (d: Application["documents"][number]) => {
    if (busy) return;
    const name = documentName(d.type);
    const tab = window.open("", "_blank");
    if (!tab) return setFailed({ name, message: "Your browser blocked the new tab. Allow pop-ups for Vendora, then try again." });
    tab.opener = null; // the file's site can't reach back into this one
    tab.document.title = `Opening ${name}…`;
    setBusy(d.id);
    setFailed(null);
    link(d.id)
      .then((url) => tab.location.replace(url))
      .catch((err: unknown) => {
        tab.close();
        setFailed({ name, message: problem(err) });
      })
      .finally(() => setBusy(null));
  };
  return (
    <RowsCard title="Documents" aside={a.documents.length > 0 && <p className="type-body-xs text-text-secondary">Links work for 5 minutes · each opening is recorded</p>}>
      {failed && (
        <li>
          <Alert tone="danger" role="alert" title={`We couldn't open ${failed.name}`} className="my-2">
            {failed.message}
          </Alert>
        </li>
      )}
      {a.documents.length === 0 ? (
        <AttentionRow icon="info" tone="info" title="No documents" detail="The seller hasn't uploaded any." />
      ) : (
        a.documents.map((d) => (
          <AttentionRow key={d.id} icon="lock" tone="info" title={documentName(d.type)} detail={documentDetail(d)}>
            {/* Not disabled while the link comes, so keyboard users keep their place. */}
            <Button variant="outline" size="s" icon="external-link" aria-busy={busy === d.id || undefined} onClick={() => open(d)}>
              Open<span className="sr-only"> {documentName(d.type)} in a new tab</span>
            </Button>
          </AttentionRow>
        ))
      )}
    </RowsCard>
  );
}

/** Figma "History": the audit log of this store, newest first. */
function History({ application: a }: { application: Application }) {
  return (
    <RowsCard title="History">
      {a.history.length === 0 ? (
        <AttentionRow icon="clock" tone="info" title="Nothing yet" detail="Decisions and looks at private details are recorded here." />
      ) : (
        a.history.map((h, i) => {
          const look = historyLook(h);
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
