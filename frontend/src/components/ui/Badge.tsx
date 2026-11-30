import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "deal" | "new" | "bestseller" | "ai" | "success" | "neutral" | "warning" | "danger";

// Figma "Badge" has the first six. Warning and Danger reuse the Alert colors for status labels in Seller Center and Admin.
const VARIANT: Record<BadgeVariant, string> = {
  deal: "bg-bg-danger text-text-inverse",
  new: "bg-bg-inverse text-text-inverse",
  bestseller: "bg-bg-accent-subtle text-text-accent",
  ai: "bg-bg-ai-subtle text-text-ai",
  success: "bg-bg-success-subtle text-text-success",
  neutral: "bg-bg-muted text-text-secondary",
  warning: "bg-bg-warning-subtle text-text-warning",
  danger: "bg-bg-danger-subtle text-text-danger"
};

/** Figma "Badge": a small label (4 × 8 padding, Label/S). */
export function Badge({ variant = "neutral", className, children }: { variant?: BadgeVariant; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-sm px-2 py-1 type-label-s", VARIANT[variant], className)}>{children}</span>;
}
