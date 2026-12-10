import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { RadioCards } from "@/components/ui/RadioCards";
import { FormError } from "@/pages/auth/parts";
import { problem } from "@/pages/account/security/securityApi";
import { formatBytes, formatList, uploadFile, uploadProblem, UPLOAD_RULES } from "@/seller/uploads";
import { onboardingKey, useOnboardingChange } from "./onboardingApi";
import { StepActions, StepCard } from "./OnboardingParts";
import { useLeaveGuard } from "./useLeaveGuard";
import {
  checkVerification,
  DOCUMENT_NAMES,
  documentRows,
  documentsMissing,
  MAX_DOCUMENTS,
  type BusinessType,
  type DocumentRow,
  type Errors,
  type Onboarding,
  type SellerStore,
  type StoreDocument,
  type VerificationField,
  type VerificationForm
} from "./onboardingState";

const ORDER: VerificationField[] = ["legalName", "registrationNo", "tin", "documents"];
const DOCS = UPLOAD_RULES.store_document;
/** The names of files chosen on this device (the API keeps none), so a row says "dti-certificate.pdf" for this visit. */
const fileNames = new Map<string, string>();

/**
 * Step 2, "Verify your business" (Figma "Seller Onboarding — Desktop"): individual or registered business, the legal
 * name, the DTI/SEC number, the TIN, and the documents. Documents upload on their own as they're chosen; the fields
 * are saved by Continue (PUT /seller/store/verification). The TIN is never shown again, only its last 3 digits.
 */
export function VerificationStep({ o, onDone, onBack }: { o: Onboarding; onDone: () => void; onBack: () => void }) {
  const store = o.store!; // this step opens only once the store exists (stepFrom)
  const client = useQueryClient();
  const formId = useId();
  const v = store.verification;
  const tinSaved = v.tinLast3 !== null;
  const initial: VerificationForm = { businessType: v.businessType, legalName: v.legalName ?? "", registrationNo: v.registrationNo ?? "", tin: "" };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors<VerificationField>>({});
  const [formError, setFormError] = useState("");
  const changed = form.businessType !== initial.businessType || form.legalName !== initial.legalName || form.registrationNo !== initial.registrationNo || form.tin !== "";
  const guard = useLeaveGuard(changed);
  const business = form.businessType === "REGISTERED_BUSINESS";

  const save = useOnboardingChange((f: VerificationForm) =>
    unwrap(
      api.PUT("/api/v1/seller/store/verification", {
        body: { businessType: f.businessType, legalName: f.legalName.trim(), registrationNo: f.businessType === "REGISTERED_BUSINESS" ? f.registrationNo.trim() : null, tin: f.tin.trim() }
      })
    )
  );

  const fieldId = (k: VerificationField) => `${formId}-${k}`;
  const focusFirst = (found: Errors<VerificationField>) => document.getElementById(fieldId(ORDER.find((k) => found[k]) ?? "legalName"))?.focus();
  const set = (k: "legalName" | "registrationNo" | "tin") => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    const needsSaving = changed || !tinSaved;
    const found: Errors<VerificationField> = needsSaving ? checkVerification(form, { tinSaved }) : {};
    const docs = documentsMissing(business, store.documents);
    if (docs) found.documents = docs;
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    if (needsSaving) {
      try {
        await save.mutateAsync(form);
      } catch (err) {
        if (err instanceof ApiError && err.fields.length) {
          const fromApi = Object.fromEntries(err.fields.map((f) => [f.path, f.message])) as Errors<VerificationField>;
          setErrors(fromApi);
          focusFirst(fromApi);
        } else {
          if (err instanceof ApiError && (err.status === 403 || err.status === 409)) void client.invalidateQueries({ queryKey: onboardingKey });
          setFormError(problem(err));
        }
        return;
      }
    }
    guard.release();
    onDone();
  };

  return (
    <StepCard
      step="verification"
      title="Verify your business"
      intro="Philippine law and Vendora's buyer protection require us to know who's selling. Your documents are kept private and only seen by our review team."
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        {formError && <FormError>{formError}</FormError>}
        <RadioCards<BusinessType>
          legend="Who's selling?"
          hideLegend
          value={form.businessType}
          onChange={(businessType) => {
            setForm((f) => ({ ...f, businessType }));
            setErrors({});
          }}
          className="grid gap-3 sm:grid-cols-2"
          options={[
            { value: "INDIVIDUAL", title: "Individual seller", description: "Sell under your own name · valid government ID", icon: "user" },
            { value: "REGISTERED_BUSINESS", title: "Registered business", description: "DTI or SEC registration · for shops and brands", icon: "store" }
          ]}
        />
        <div className={business ? "grid gap-5 sm:grid-cols-2 sm:gap-4" : "contents"}>
          <FormField
            label={business ? "Registered business name" : "Full name (as on your ID)"}
            autoComplete={business ? "organization" : "name"}
            maxLength={150}
            value={form.legalName}
            onChange={set("legalName")}
            error={errors.legalName}
            id={fieldId("legalName")}
          />
          {business && (
            <FormField
              label="DTI / SEC registration no."
              placeholder="e.g. DTI-3810-2219"
              maxLength={50}
              value={form.registrationNo}
              onChange={set("registrationNo")}
              error={errors.registrationNo}
              id={fieldId("registrationNo")}
            />
          )}
        </div>
        <FormField
          label="TIN (Taxpayer Identification Number)"
          inputMode="numeric"
          autoComplete="off"
          placeholder={tinSaved ? `•••-•••-•••-${v.tinLast3}` : "123-456-789-000"}
          maxLength={20}
          value={form.tin}
          onChange={set("tin")}
          error={errors.tin}
          id={fieldId("tin")}
          helper={tinSaved ? `Saved, ending in ${v.tinLast3}. We never show the full number: type it again only to change this step.` : "Needed for BIR receipts and payouts"}
        />
        <Documents store={store} rows={documentRows(business)} error={errors.documents} errorId={fieldId("documents")} onChange={() => setErrors((x) => ({ ...x, documents: undefined }))} />
        <Alert title="Review takes 1–2 business days">You can add products while we review — they go live once your store is approved.</Alert>
        <StepActions back={onBack}>
          <Button type="submit" variant="primary" size="l" trailingIcon="arrow-right" busy={save.isPending} className="max-sm:w-full">
            Continue to payouts
          </Button>
        </StepActions>
      </form>
      {guard.modal}
    </StepCard>
  );
}

/**
 * The documents, one row per kind (decided 2026-12-10). Choosing a file uploads it straight away: a ticket, Cloudinary
 * (a private file), then POST /seller/store/documents. Each file can be removed (DELETE, which deletes the file too).
 */
function Documents({ store, rows, error, errorId, onChange }: { store: SellerStore; rows: DocumentRow[]; error?: string; errorId: string; onChange: () => void }) {
  const full = store.documents.length >= MAX_DOCUMENTS;
  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={`${errorId}-help`}>
      <legend className="mb-1.5 type-label-m text-text-primary">Documents</legend>
      <p id={`${errorId}-help`} className="type-body-xs text-text-secondary">
        {`${formatList(DOCS.formats)} · max 10 MB each. A photo or a scan is fine.`}
      </p>
      {rows.map((row) => (
        <DocumentKind key={row.type} row={row} documents={store.documents.filter((d) => d.type === row.type)} full={full} onChange={onChange} />
      ))}
      {full && <p className="type-body-xs text-text-secondary">{`You've added ${MAX_DOCUMENTS} documents, the most a store can have. Remove one to add another.`}</p>}
      {/* Focusable, so Continue can move to it when a document is missing (like a field with an error). */}
      <p id={errorId} tabIndex={-1} className={error ? "flex items-center gap-1.5 type-body-xs text-text-danger outline-none" : "sr-only"}>
        {error && (
          <>
            <Icon name="circle-x" size={14} className="shrink-0" />
            {error}
          </>
        )}
      </p>
    </fieldset>
  );
}

function DocumentKind({ row, documents, full, onChange }: { row: DocumentRow; documents: StoreDocument[]; full: boolean; onChange: () => void }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null); // "upload" or the id of the document being removed
  const [error, setError] = useState("");
  const done = documents.length > 0;
  const id = useId();

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setBusy("upload");
    try {
      const publicId = await uploadFile("store_document", file);
      const before = new Set(documents.map((d) => d.id));
      const next = await unwrap(api.POST("/api/v1/seller/store/documents", { body: { type: row.type, publicId } }));
      const added = next.store?.documents.find((d) => d.type === row.type && !before.has(d.id));
      if (added) fileNames.set(added.id, file.name);
      client.setQueryData(onboardingKey, next);
      onChange();
    } catch (err) {
      setError(uploadProblem(err));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (doc: StoreDocument) => {
    setError("");
    setBusy(doc.id);
    try {
      client.setQueryData(onboardingKey, await unwrap(api.DELETE("/api/v1/seller/store/documents/{id}", { params: { path: { id: doc.id } } })));
      fileNames.delete(doc.id);
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-2 rounded-[10px] p-3.5 inset-ring inset-ring-border-default">
      <div className="flex items-center gap-3">
        <Icon name={done ? "circle-check" : "badge-check"} size={20} className={done ? "shrink-0 text-icon-success" : "shrink-0 text-icon-secondary"} />
        <div className="flex min-w-0 flex-1 flex-col">
          <p id={`${id}-title`} className="type-label-s text-text-primary">
            {row.title}
            {done && <span className="sr-only"> (added)</span>}
          </p>
          <p className="type-body-xs text-text-secondary">{row.sub}</p>
        </div>
        <Button variant="outline" size="s" icon="plus" busy={busy === "upload"} disabled={full || (busy !== null && busy !== "upload")} onClick={() => input.current?.click()}>
          {busy === "upload" ? "Uploading…" : done ? "Add another" : "Choose file"}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          accept="image/jpeg,image/png,application/pdf"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {documents.length > 0 && (
        <ul className="flex flex-col gap-2">
          {documents.map((d) => {
            const name = fileNames.get(d.id) ?? `${DOCUMENT_NAMES[d.type]}${d.format ? ` (${d.format.toUpperCase()})` : ""}`;
            return (
              <li key={d.id} className="flex items-center gap-2.5 rounded-[10px] bg-bg-subtle py-1.5 pr-1.5 pl-3.5">
                <Icon name="circle-check" size={18} className="shrink-0 text-icon-success" />
                <span className="min-w-0 flex-1 truncate type-label-s text-text-primary">{name}</span>
                {d.bytes !== null && <span className="shrink-0 type-body-xs text-text-secondary">{formatBytes(d.bytes)}</span>}
                <IconButton icon="trash" size="s" label={`Remove ${name}`} disabled={busy !== null} onClick={() => void remove(d)} />
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="flex items-center gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
