import { useId, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/time";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { useAuditLog } from "./auditApi";
import { adminChoices, ALL, AREAS, auditHref, datesProblem, datesText, entryActor, entryDetail, filtered, manilaToday, parseAuditView, targetName, type AuditEntry, type AuditLog, type AuditView } from "./auditState";

/**
 * /admin/audit (Figma "Audit Log — Desktop", every admin): every admin action and every look at sensitive data, newest
 * first, in plain words. Read-only. The filters (area, admin, dates, and one record when another page links here) live in
 * the address, so Back, reload and shared links work.
 */
export default function AuditPage() {
  const [params] = useSearchParams();
  const view = useMemo(() => parseAuditView(params), [params]);
  const log = useAuditLog(view);
  const data = log.data;
  if (!data && log.isError) return <AdminLoadError error={log.error} what="the audit log" onRetry={() => void log.refetch()} />;
  return (
    <>
      <Filters view={view} data={data} />
      {data ? <Results view={view} data={data} busy={log.isPlaceholderData} /> : <Loading />}
    </>
  );
}

function Filters({ view, data }: { view: AuditView; data: AuditLog | undefined }) {
  const navigate = useNavigate();
  const go = (next: Partial<AuditView>) => void navigate(auditHref({ ...view, ...next, page: 1 }));
  const [choosing, setChoosing] = useState(false);
  const dated = Boolean(view.from || view.to);
  return (
    <div className="flex flex-wrap items-center gap-2 lg:gap-3">
      <FilterMenu label="Area" value={view.area} options={AREAS} onChange={(area) => go({ area })} />
      <FilterMenu label="Admin" value={view.actor} options={adminChoices(data?.admins, view.actor, data?.items)} onChange={(actor) => go({ actor })} />
      <div className="flex items-center gap-1">
        <Button variant="outline" size="s" trailingIcon="chevron-down" aria-haspopup="dialog" onClick={() => setChoosing(true)}>
          <span className="sr-only">Dates: </span>
          {datesText(view.from, view.to)}
        </Button>
        {dated && <IconButton icon="x" size="s" label="Show all dates" onClick={() => go({ from: "", to: "" })} />}
      </div>
      {view.target && (
        <ButtonLink to={auditHref({ ...view, target: "", page: 1 })} variant="secondary" size="s" trailingIcon="x" className="max-w-full min-w-0">
          <span className="truncate">Only {targetName(view.target, data?.items)}</span>
          <span className="sr-only"> (show everything)</span>
        </ButtonLink>
      )}
      <p className="type-body-xs text-text-secondary lg:ml-auto">Read-only · every action and every look at sensitive data</p>
      <DatesModal
        view={view}
        open={choosing}
        onOpenChange={setChoosing}
        onChoose={(from, to) => {
          setChoosing(false);
          go({ from, to });
        }}
      />
    </div>
  );
}

/** Figma draws one button ("Nov 1 – Nov 27"): it opens the shared Modal with a first and a last day (either can stay empty). */
function DatesModal({ view, open, onOpenChange, onChoose }: { view: AuditView; open: boolean; onOpenChange: (open: boolean) => void; onChoose: (from: string, to: string) => void }) {
  const formId = useId();
  const [error, setError] = useState<string>();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const from = String(form.get("from") ?? "");
    const to = String(form.get("to") ?? "");
    const problem = datesProblem(from, to);
    setError(problem);
    if (!problem) onChoose(from, to);
  };
  const today = manilaToday();
  const change = (next: boolean) => {
    setError(undefined);
    onOpenChange(next);
  };
  return (
    <Modal open={open} onOpenChange={change} icon="clock" title="Choose dates" description="Philippine time, both days included. Leave one empty for no limit on that side." confirmLabel="Show these dates" formId={formId}>
      <form id={formId} noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <FormField type="date" name="from" label="First day" defaultValue={view.from} max={today} error={error} onChange={() => setError(undefined)} />
        <FormField type="date" name="to" label="Last day" defaultValue={view.to} max={today} onChange={() => setError(undefined)} />
      </form>
    </Modal>
  );
}

function Results({ view, data, busy }: { view: AuditView; data: AuditLog; busy: boolean }) {
  if (data.items.length === 0) {
    if (data.totalItems > 0) return <EmptyList icon="clock" title={`There's nothing on page ${view.page}`} message="The entries fit on fewer pages." action={{ label: "Go to page 1", to: auditHref({ ...view, page: 1 }) }} />;
    return filtered(view) ? (
      <EmptyList icon="clock" title="Nothing matches these filters" message="Try another area, admin or dates." action={{ label: "Clear the filters", to: auditHref(ALL) }} />
    ) : (
      <EmptyList icon="clock" title="Nothing recorded yet" message="Every admin action, and every look at sensitive data, shows here as it happens." />
    );
  }
  return (
    <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
      <Table items={data.items} />
      <Cards items={data.items} />
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <p className="type-body-s text-text-secondary">{showingText(data)}</p>
        <PrevNext label="Audit log pages" page={view.page} totalPages={data.totalPages} href={(page) => auditHref({ ...view, page })} />
      </div>
    </div>
  );
}

const LIST_NAME = "The audit log, the newest first";
const Nothing = () => (
  <>
    <span aria-hidden>—</span>
    <span className="sr-only">None</span>
  </>
);

/** Figma's table: When, What happened (with the reason, note or reference), Admin and IP. */
function Table({ items }: { items: AuditEntry[] }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[48rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "w-45 pl-5")}>
              When
            </th>
            <th scope="col" className={th}>
              What happened
            </th>
            <th scope="col" className={cn(th, "w-40")}>
              Admin
            </th>
            <th scope="col" className={cn(th, "w-36 pr-5")}>
              IP
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => {
            const detail = entryDetail(e);
            return (
              <tr key={e.id} className="border-b border-border-default last:border-b-0">
                <td className="py-3.5 pr-2 pl-5 type-body-xs text-text-secondary">{formatWhen(e.at)}</td>
                <td className="px-2 py-3.5">
                  <p className="type-label-s break-words text-text-primary">{e.summary}</p>
                  {detail && <p className="pt-0.5 type-body-xs break-words text-text-secondary">{detail}</p>}
                </td>
                <td className="px-2 py-3.5 type-body-s break-words text-text-primary">{entryActor(e) ?? <Nothing />}</td>
                <td className="py-3.5 pr-5 pl-2 type-body-xs break-all text-text-secondary">{e.ip ?? <Nothing />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (Figma has no phone frame for Admin): a card per entry. */
function Cards({ items }: { items: AuditEntry[] }) {
  return (
    <ul aria-label={LIST_NAME} className="flex flex-col gap-3 @min-[48rem]:hidden">
      {items.map((e) => {
        const detail = entryDetail(e);
        return (
          <li key={e.id} className="flex flex-col gap-1 rounded-xl border border-border-default bg-bg-page p-4">
            <p className="type-label-s break-words text-text-primary">{e.summary}</p>
            {detail && <p className="type-body-xs break-words text-text-secondary">{detail}</p>}
            <p className="pt-1 type-body-xs break-words text-text-secondary">{[formatWhen(e.at), entryActor(e), e.ip].filter(Boolean).join(" · ")}</p>
          </li>
        );
      })}
    </ul>
  );
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the audit log…
      </p>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
