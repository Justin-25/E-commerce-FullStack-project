import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";

/** Figma's white account card: radius 16, 1px border; rows sit between thin lines. `title` is its H2. */
export function SecurityCard({ title, label, aside, children }: { title?: string; label?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title ? undefined : label} className="flex flex-col rounded-xl border border-border-default bg-bg-page px-4 py-2 lg:px-6">
      {title && (
        <div className="flex items-center justify-between gap-3 pt-3">
          <h2 className="type-heading-h4 text-text-primary">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const TONE = {
  neutral: "bg-bg-muted text-icon-primary",
  success: "bg-bg-success-subtle text-icon-success",
  warning: "bg-bg-warning-subtle text-icon-warning"
};

/** Figma "settingRow": a 40px icon circle, a title with a smaller line under it, and what can be done on the right. */
export function SettingRow({ icon, tone = "neutral", title, tag, note, children }: { icon: IconName; tone?: keyof typeof TONE; title: string; tag?: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3.5 border-b border-border-default py-3.5 last:border-b-0">
      <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", TONE[tone])}>
        <Icon name={icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-center gap-2 type-label-m text-text-primary">
          {title}
          {tag}
        </p>
        {note && <p className="break-words type-body-xs text-text-secondary">{note}</p>}
      </div>
      {children}
    </li>
  );
}

/** Grey rows while a card loads (no shimmer: the motion rules have no looping animations). */
export function LoadingRows({ rows }: { rows: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-6 py-4">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Alert
      tone="danger"
      title={`We couldn't load ${what}`}
      className="my-3"
      action={
        <Button variant="outline" size="s" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      Check your connection and try again.
    </Alert>
  );
}
