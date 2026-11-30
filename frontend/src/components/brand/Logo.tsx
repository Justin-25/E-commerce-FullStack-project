import { Link } from "react-router";
import { cn } from "@/lib/cn";

/**
 * Figma "Logo". Default: a navy 32 px mark with an orange V and the navy "Vendora" wordmark. Inverse: the colors swap
 * inside a navy pill (8 × 12 padding). `bare` drops the pill on surfaces that are already navy (the dashboard sidebar),
 * where it can't be seen anyway and would only take room. It links home and is named "Vendora home" for screen readers.
 */
export function Logo({ inverse = false, bare = false, to = "/", className }: { inverse?: boolean; bare?: boolean; to?: string; className?: string }) {
  return (
    <Link to={to} aria-label="Vendora home" className={cn("inline-flex shrink-0 items-center gap-2 rounded-md", inverse && !bare && "bg-bg-inverse px-3 py-2", className)}>
      <LogoMark inverse={inverse} />
      <span aria-hidden className={cn("font-heading text-[1.5rem]/[1.875rem] font-extrabold tracking-[-0.02em]", inverse ? "text-text-inverse" : "text-text-primary")}>
        Vendora
      </span>
    </Link>
  );
}

export function LogoMark({ inverse = false, size = 32 }: { inverse?: boolean; size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 32 32" className="shrink-0">
      <rect width="32" height="32" rx="8" fill={inverse ? "var(--vd-orange-500)" : "var(--vd-navy-900)"} />
      <path d="M9 10l7 12 7-12" fill="none" stroke={inverse ? "var(--vd-navy-900)" : "var(--vd-orange-500)"} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
