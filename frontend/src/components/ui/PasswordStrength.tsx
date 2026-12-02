import type { Strength } from "@/auth/authUtils";
import { cn } from "@/lib/cn";

const LOOK: Record<Strength, { bars: number; bar: string; text: string; label: string }> = {
  weak: { bars: 1, bar: "bg-bg-danger", text: "text-text-danger", label: "Weak — add more characters" },
  fair: { bars: 2, bar: "bg-icon-warning", text: "text-text-warning", label: "Fair — try a longer passphrase" },
  good: { bars: 3, bar: "bg-bg-success", text: "text-text-success", label: "Good password" },
  strong: { bars: 4, bar: "bg-bg-success", text: "text-text-success", label: "Strong password" }
};

/** Figma "PasswordStrength": four 4 px bars and a Label/XS line in the strength's color. Nothing while the field is empty. */
export function PasswordStrength({ strength, id }: { strength: Strength | null; id?: string }) {
  if (!strength) return null;
  const look = LOOK[strength];
  return (
    <div id={id} className="flex flex-col gap-1.5">
      <div aria-hidden className="flex gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-[2px]", i < look.bars ? look.bar : "bg-bg-muted")} />
        ))}
      </div>
      <p className={cn("type-label-xs", look.text)}>{look.label}</p>
    </div>
  );
}
