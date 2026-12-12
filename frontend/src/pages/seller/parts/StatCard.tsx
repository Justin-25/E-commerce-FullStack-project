import { Icon } from "@/components/icons/Icon";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { CARD } from "../onboarding/OnboardingParts";

export type StatView = {
  key: string;
  label: string;
  value: string;
  /** The value is a rating out of 5 (a star after it). */
  stars?: boolean;
  badge: { label: string; variant: BadgeVariant } | null;
  note: string;
  /** Read after the badge when the note isn't the comparison ("+8.1%, vs last week · 12 to ship today"). */
  badgeSuffix: string | null;
};

/** Figma "StatCard" (Dashboard, Payouts): the label, the value (Price/L), a badge and a short note. */
export function StatCard({ stat, noteId, className }: { stat: StatView; /** For aria-describedby (Payouts: why Request payout is off). */ noteId?: string; className?: string }) {
  return (
    <div className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4 sm:p-5", className)}>
      <h2 className="type-body-s text-text-secondary">{stat.label}</h2>
      <p className="type-price-l text-text-primary">
        {stat.value}
        {stat.stars && (
          <>
            <Icon name="star-filled" size={22} className="ml-1 inline-block -translate-y-0.5 align-middle text-icon-warning" />
            <span className="sr-only"> out of 5</span>
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {stat.badge && (
          <Badge variant={stat.badge.variant}>
            {stat.badge.label}
            {stat.badgeSuffix && <span className="sr-only"> {stat.badgeSuffix},</span>}
          </Badge>
        )}
        {/* On its own line when it doesn't fit beside the badge (phones). */}
        <p id={noteId} className="min-w-0 grow type-body-xs text-text-muted">
          {stat.note}
        </p>
      </div>
    </div>
  );
}
