import { useId, useRef } from "react";
import { Icon } from "@/components/icons/Icon";

type Props = {
  label: string;
  /** Figma's form field on the dashboards: the label above the box, and the sparkles in it. */
  showLabel?: boolean;
  placeholder: string;
  onAsk: (question: string) => void;
};

/** The one-line question box on a page ("Ask about this product", the dashboards): sending opens the chat panel and asks there. */
export function AskBox({ label, showLabel = false, placeholder, onAsk }: Props) {
  const box = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const input = box.current;
        const question = input?.value.trim();
        if (!input || !question) return input?.focus();
        onAsk(question);
        input.value = "";
      }}
      className="flex flex-col gap-1.5"
    >
      <label htmlFor={id} className={showLabel ? "type-label-s text-text-primary" : "sr-only"}>
        {label}
      </label>
      <div className="flex h-12 items-center gap-2 rounded-lg bg-bg-page pl-4 pr-1.5 inset-ring inset-ring-border-default focus-within:inset-ring-2 focus-within:inset-ring-border-focus">
        {showLabel && <Icon name="sparkles" size={18} className="text-icon-ai" />}
        <input id={id} ref={box} maxLength={1000} enterKeyHint="send" placeholder={placeholder} className="h-full min-w-0 flex-1 text-ellipsis bg-transparent type-body-s text-text-primary outline-none placeholder:text-text-muted" />
        <button type="submit" aria-label="Send" className="flex size-9 shrink-0 items-center justify-center rounded-md bg-bg-ai text-icon-inverse hover:bg-bg-ai/90">
          <Icon name="send" size={18} />
        </button>
      </div>
    </form>
  );
}
