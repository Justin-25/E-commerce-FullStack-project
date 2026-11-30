import { cn } from "@/lib/cn";
import { ICON_PATHS, type IconName, type IconPath } from "./iconPaths";

type IconProps = {
  name: IconName;
  /** Figma sizes: 14, 16, 18, 20, 22, 24. */
  size?: number;
  className?: string;
  /** Only for an icon that means something on its own; most icons sit next to text and stay hidden from screen readers. */
  label?: string;
};

/** The design's 24×24 line icons, drawn in the text color (so `text-icon-ai` colors it). */
export function Icon({ name, size = 20, className, label }: IconProps) {
  const paths: readonly IconPath[] = ICON_PATHS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      focusable="false"
      className={cn("shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {paths.map((p, i) =>
        p.fill ? (
          <path key={i} d={p.d} fill="currentColor" />
        ) : (
          <path key={i} d={p.d} stroke="currentColor" strokeWidth={p.stroke} strokeLinecap="round" strokeLinejoin="round" />
        )
      )}
    </svg>
  );
}

export type { IconName };
