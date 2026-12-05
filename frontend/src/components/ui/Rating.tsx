import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";

const compact = new Intl.NumberFormat("en-PH");

/** Figma "Rating": five 14 px stars, the score (Label/S) and the count in brackets (Body/XS muted). `stars` alone: a review's stars. */
export function Rating({ value, count, stars = false, className }: { value: number; count?: number; stars?: boolean; className?: string }) {
  const filled = Math.round(Math.min(5, Math.max(0, value)));
  const score = value.toFixed(1);
  const spoken = `Rated ${stars ? String(value) : score} out of 5${count !== undefined ? `, ${compact.format(count)} ${count === 1 ? "rating" : "ratings"}` : ""}`;
  return (
    <span role="img" aria-label={spoken} className={cn("inline-flex items-center gap-1", className)}>
      <span className="flex gap-px">
        {[0, 1, 2, 3, 4].map((i) => (
          <Icon key={i} name={i < filled ? "star-filled" : "star"} size={14} className={i < filled ? "text-icon-rating" : "text-border-strong"} />
        ))}
      </span>
      {!stars && <span className="type-label-s text-text-primary">{score}</span>}
      {count !== undefined && <span className="type-body-xs text-text-muted">({compact.format(count)})</span>}
    </span>
  );
}
