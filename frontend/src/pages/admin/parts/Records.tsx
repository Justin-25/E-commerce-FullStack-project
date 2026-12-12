import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { CARD } from "@/pages/seller/onboarding/OnboardingParts";

// Pieces of Admin's "one record" pages (an application, an account, a store) and of the lists that lead to them.

export type Fact = { label: string; value: ReactNode };

/** Figma kv(): a label on the left, its value on the right, one row each. */
export function FactList({ facts }: { facts: Fact[] }) {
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

/** A card with a heading and rows (AttentionRow): Checks, Documents, History, Security activity. */
export function RowsCard({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "flex min-w-0 flex-col px-5 py-2 sm:px-6")}>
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

/** The words that go to the seller with a decision, shown once more before it's made. */
export function NoteQuote({ label = "Your note", note }: { label?: string; note: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-bg-subtle px-4 py-3">
      <p className="type-label-xs text-text-secondary">{label}</p>
      <p className="max-h-40 overflow-y-auto type-body-s break-words whitespace-pre-line text-text-primary">{note}</p>
    </div>
  );
}

/** The address has no record behind it (a wrong link, or it's gone): say so, with the way back to the list. */
export function MissingRecord({ title, message, back }: { title: string; message: string; back?: { label: string; to: string } }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "flex flex-col items-center gap-2 px-6 py-12 text-center")}>
      <h2 id={titleId} className="type-heading-h4 text-text-primary">
        {title}
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">{message}</p>
      {back && (
        <ButtonLink to={back.to} variant="outline" className="mt-2">
          {back.label}
        </ButtonLink>
      )}
    </section>
  );
}

/**
 * Figma cAvatar(): a list's first column, the picture (or initials) with the name and a smaller line. The name is the
 * link to the record. `back`: the list as it's shown now, so the record's "Back to …" returns to the same tab and page.
 */
export function RecordName({ to, back, name, detail, src, tone = "muted" }: { to: string; back: string; name: string; detail: ReactNode; src?: string | null; tone?: "muted" | "accent" | "ai" }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} src={src} size="m" tone={tone} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link to={to} state={{ back }} className="self-start rounded-sm type-label-s break-words text-text-primary hover:underline">
          {name}
        </Link>
        <p className="type-body-xs break-words text-text-secondary">{detail}</p>
      </div>
    </div>
  );
}

/** The › at the end of a row: the same link as the name, for the mouse (keyboards and screen readers have the name's). */
export function RowChevron({ to, back }: { to: string; back: string }) {
  return (
    <Link to={to} state={{ back }} tabIndex={-1} aria-hidden className="-m-2 flex size-9 items-center justify-center rounded-full text-icon-secondary hover:bg-bg-muted">
      <Icon name="chevron-right" size={18} />
    </Link>
  );
}
