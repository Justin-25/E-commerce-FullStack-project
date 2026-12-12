import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";

/** A small copy icon beside something to copy: it turns into a check for 2 seconds, and screen readers hear `copied`. */
export function CopyButton({ value, label, copied: said }: { value: string; /** "Copy order number" */ label: string; /** "Order number copied" */ copied: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined)}
        className="-m-1 flex size-7 shrink-0 items-center justify-center rounded-full text-icon-secondary hover:bg-bg-muted"
      >
        <Icon name={copied ? "check" : "copy"} size={14} />
      </button>
      <span role="status" className="sr-only">
        {copied ? said : ""}
      </span>
    </>
  );
}
