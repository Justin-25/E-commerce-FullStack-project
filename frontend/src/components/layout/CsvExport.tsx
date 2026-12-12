import { useState } from "react";
import { ApiError } from "@/api/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { PageActions } from "./PageActions";

/**
 * Figma "Export CSV" in a list's top bar: busy while the file comes, then read out by name; a failure says why, with
 * Try again. `run` downloads the file and answers with the words to read out. `what`: "your orders", "the users".
 */
export function CsvExport({ what, run }: { what: string; run: () => Promise<string> }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    setError(null);
    run()
      .then(setSaid)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <PageActions>
        <Button variant="outline" size="m" busy={busy} onClick={start}>
          Export CSV
        </Button>
      </PageActions>
      <p role="status" className="sr-only">
        {said}
      </p>
      {error && (
        <Alert
          tone="danger"
          role="alert"
          title={`We couldn't export ${what}`}
          action={
            <Button variant="outline" size="s" onClick={start}>
              Try again
            </Button>
          }
        >
          {error}
        </Alert>
      )}
    </>
  );
}
