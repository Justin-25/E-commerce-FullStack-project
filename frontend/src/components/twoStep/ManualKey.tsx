import { useState } from "react";
import { Icon } from "@/components/icons/Icon";

/** Figma "ManualKey": the same secret to type in by hand, with a copy button. */
export function ManualKey({ value }: { value: string }) {
  const [said, setSaid] = useState("");
  const copy = () =>
    navigator.clipboard.writeText(value.replaceAll(" ", "")).then(
      () => setSaid("Copied"),
      () => setSaid("Couldn't copy. Select the key and copy it by hand.")
    );
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-bg-subtle p-3.5">
      <p className="type-body-xs text-text-secondary">Can't scan it? Enter this key instead</p>
      <div className="flex items-center gap-2">
        <p data-testid="manual-key" className="min-w-0 flex-1 break-words type-label-m text-text-primary">
          {value}
        </p>
        <button type="button" aria-label="Copy the key" onClick={() => void copy()} className="flex size-8 shrink-0 items-center justify-center rounded-full text-icon-secondary hover:bg-bg-muted">
          <Icon name="copy" size={18} />
        </button>
      </div>
      <p role="status" className="type-body-xs text-text-secondary empty:hidden">
        {said}
      </p>
    </div>
  );
}
