import { useEffect, useRef } from "react";
import { BackupCodes } from "@/components/twoStep/BackupCodes";

/** Figma "Backup Codes": takes the page's place (never an address of its own, so the codes aren't in the history). */
export function BackupCodesPage({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus(); // the form or Modal that had focus is gone; screen readers start at the new title
  }, []);
  return (
    <>
      <title>Save your backup codes · Vendora</title>
      <div className="flex flex-col gap-1">
        <h1 ref={heading} tabIndex={-1} className="type-heading-h2 text-text-primary outline-none lg:type-heading-h1">
          Save your backup codes
        </h1>
        <p className="type-body-s text-text-secondary">
          Each code works once if you can't use your authenticator app. Keep them somewhere safe, like a password manager or a printed page.
        </p>
      </div>
      <div className="rounded-xl border border-border-default bg-bg-page p-4 lg:p-6">
        <div className="flex max-w-110 flex-col gap-4">
          <BackupCodes codes={codes} doneLabel="Done" onDone={onDone} />
        </div>
      </div>
    </>
  );
}
