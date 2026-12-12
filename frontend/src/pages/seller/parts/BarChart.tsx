import { cn } from "@/lib/cn";

export type ChartBar = {
  day: string;
  /** Under the bar: "Sat", "Nov 21" or "14"; null = no label. */
  label: string | null;
  /** The screen reader table's row: "Saturday, Nov 21". */
  fullLabel: string;
  /** Above the bar on wider screens ("₱31.8k"), with `showValues`. */
  short: string;
  amount: string;
  /** Height against the best day, 0–100. */
  heightPct: number;
  /** Today's bar is navy (Figma), the others orange. */
  today: boolean;
};

/**
 * Figma's bar chart: a bar a day, today's navy and the rest orange, drawn with plain elements (no chart library).
 * Screen readers get a table instead.
 */
export function BarChart({ bars, caption, valueHeader, showValues = false, gapClass }: { bars: ChartBar[]; caption: string; valueHeader: string; showValues?: boolean; gapClass: string }) {
  return (
    <>
      <div aria-hidden className={cn("flex items-stretch", gapClass)}>
        {bars.map((b) => (
          <div key={b.day} title={`${b.fullLabel}: ${b.amount}`} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            {showValues && <span className="hidden h-4 type-label-xs text-text-secondary sm:block">{b.short}</span>}
            <div className="flex h-40 w-full items-end">
              <div
                className={cn("w-full rounded-t-md", b.heightPct === 0 ? "h-0.5 rounded-none bg-border-default" : b.today ? "bg-bg-inverse" : "bg-bg-accent")}
                style={b.heightPct === 0 ? undefined : { height: `max(4px, ${b.heightPct}%)` }}
              />
            </div>
            <span className="h-4 whitespace-nowrap type-body-xs text-text-muted">{b.label ?? ""}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.day}>
              <th scope="row">{b.today ? `Today, ${b.fullLabel}` : b.fullLabel}</th>
              <td>{b.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
