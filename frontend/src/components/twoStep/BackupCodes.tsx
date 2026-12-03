import { useEffect, useId, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";

/**
 * Figma "BackupCodes": the 10 codes, shown this once (the API keeps only hashes). They live in memory only. Leaving is
 * possible once "I saved my backup codes" is ticked; closing the tab before that asks first.
 */
export function BackupCodes({ codes, doneLabel, onDone }: { codes: string[]; doneLabel: string; onDone: () => void }) {
  const id = useId();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const [said, setSaid] = useState("");

  useEffect(() => {
    if (saved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [saved]);

  const copy = () =>
    navigator.clipboard.writeText(codes.join("\n")).then(
      () => setSaid("Codes copied"),
      () => setSaid("Couldn't copy. Download them, or select and copy them by hand.")
    );
  const download = () => {
    const text = `Vendora backup codes\nEach code works once if you can't use your authenticator app.\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "vendora-backup-codes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaid("Codes downloaded");
  };

  return (
    <>
      <ul aria-label="Your backup codes" className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg bg-bg-subtle p-4">
        {codes.map((c) => (
          <li key={c} className="type-label-m text-text-primary">
            {c}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" icon="copy" onClick={() => void copy()}>
          Copy codes
        </Button>
        <Button variant="outline" icon="external-link" onClick={download}>
          Download
        </Button>
      </div>
      <p role="status" className="type-body-xs text-text-secondary empty:hidden">
        {said}
      </p>
      <Alert tone="warning" title="You won't see these codes again">
        Vendora only keeps a scrambled copy. You can always get new ones in Sign-in & security.
      </Alert>
      <div className="flex flex-col gap-1.5">
        <Checkbox
          label="I saved my backup codes"
          checked={saved}
          aria-invalid={error || undefined}
          aria-describedby={error ? id : undefined}
          onChange={(e) => {
            setSaved(e.target.checked);
            setError(false);
          }}
        />
        {error && (
          <p id={id} className="flex items-center gap-1.5 type-body-xs text-text-danger">
            <Icon name="circle-x" size={14} />
            Save your codes first, then tick this box
          </p>
        )}
      </div>
      <Button variant="primary" size="l" fullWidth onClick={() => (saved ? onDone() : setError(true))}>
        {doneLabel}
      </Button>
    </>
  );
}
