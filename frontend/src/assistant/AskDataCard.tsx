import { useId } from "react";
import { useDataAssistant } from "@/app/assistantContext";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import { AskBox } from "./AskBox";
import { cardPrivacy, dataTexts, type DataArea } from "./dataTexts";

/**
 * Figma "AskYourData" on both dashboards: questions to start with and a box for your own. The answer opens in the side
 * panel (decided 2026-12-12), so the dashboard stays the same size.
 */
export function AskDataCard({ area, storeName = null, className }: { area: DataArea; storeName?: string | null; className?: string }) {
  const { ask } = useDataAssistant();
  const { ideas, cardPlaceholder } = dataTexts(area);
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-3.5 rounded-xl bg-bg-ai-subtle p-5 inset-ring inset-ring-border-ai", className)}>
      <div className="flex items-center gap-2">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-ai text-icon-inverse">
          <Icon name="sparkles" size={18} />
        </span>
        <h2 id={id} className="flex-1 type-heading-h5 text-text-primary">
          Ask your data
        </h2>
        <Badge variant="ai">Beta</Badge>
      </div>
      <p className="flex items-start gap-1.5 type-body-xs text-text-secondary">
        <Icon name="lock" size={14} className="mt-px text-icon-secondary" />
        {cardPrivacy(area === "seller" ? storeName : null)}
      </p>
      <ul aria-label="Suggested questions" className="flex flex-wrap gap-2">
        {ideas.map((q) => (
          <li key={q}>
            <Chip ai onClick={() => ask(q)}>
              {q}
            </Chip>
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        <AskBox label="Ask a question" showLabel placeholder={cardPlaceholder} onAsk={ask} />
      </div>
    </section>
  );
}
