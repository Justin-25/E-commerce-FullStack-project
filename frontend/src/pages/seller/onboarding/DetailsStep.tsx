import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { useCategories } from "@/catalog/useCategories";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { Icon } from "@/components/icons/Icon";
import { SQUARE_PHOTO } from "@/lib/photo";
import { FormError } from "@/pages/auth/parts";
import { problem } from "@/pages/account/security/securityApi";
import { fileProblem, formatList, uploadFile, uploadProblem, UPLOAD_RULES } from "@/seller/uploads";
import { onboardingKey, useOnboardingChange } from "./onboardingApi";
import { StepActions, StepCard } from "./OnboardingParts";
import { useLeaveGuard } from "./useLeaveGuard";
import { checkDetails, type DetailsField, type DetailsForm, type Errors, type Onboarding } from "./onboardingState";

const ORDER: DetailsField[] = ["name", "category", "description", "shipsFrom"];
const LOGO = UPLOAD_RULES.store_logo;

/**
 * Step 1, "Store details": name, logo, what it sells, a description and where orders ship from. The first save
 * creates the draft store (PUT /seller/store). The name becomes the store's web address, so the API keeps it unique
 * and locks it once the store is submitted.
 */
export function DetailsStep({ o, onDone }: { o: Onboarding; onDone: () => void }) {
  const store = o.store;
  const client = useQueryClient();
  const formId = useId();
  const categories = useCategories();
  const initial: DetailsForm = { name: store?.name ?? "", category: store?.category?.slug ?? "", description: store?.description ?? "", shipsFrom: store?.shipsFrom ?? "" };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors<DetailsField>>({});
  const [formError, setFormError] = useState("");
  // Before the store exists, a chosen logo waits here (with a preview link to this device's copy) and is uploaded
  // right after the first save.
  const [waitingLogo, setWaitingLogo] = useState<Waiting | null>(null);
  const wait = (file: File | null) =>
    setWaitingLogo((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return file ? { file, url: URL.createObjectURL(file) } : null;
    });
  const [logoError, setLogoError] = useState("");
  const changed = ORDER.some((k) => form[k] !== initial[k]) || waitingLogo !== null;
  const guard = useLeaveGuard(changed);
  const nameLocked = store !== null && store.status !== "DRAFT";

  const save = useOnboardingChange((f: DetailsForm) =>
    unwrap(api.PUT("/api/v1/seller/store", { body: { name: f.name.trim(), category: f.category, description: f.description.trim() || null, shipsFrom: f.shipsFrom.trim() } }))
  );
  const [uploadingWaiting, setUploadingWaiting] = useState(false);

  const fieldId = (k: DetailsField) => `${formId}-${k}`;
  const focusFirst = (found: Errors<DetailsField>) => document.getElementById(fieldId(ORDER.find((k) => found[k]) ?? "name"))?.focus();
  const set = (k: DetailsField) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!changed && o.steps.storeDetails) {
      onDone();
      return;
    }
    const found = checkDetails(form);
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    try {
      await save.mutateAsync(form);
    } catch (err) {
      if (err instanceof ApiError && err.fields.length) {
        const fromApi = Object.fromEntries(err.fields.map((f) => [f.path, f.message])) as Errors<DetailsField>;
        setErrors(fromApi);
        focusFirst(fromApi);
      } else if (err instanceof ApiError && err.details.reason === "two_factor_required") {
        await client.invalidateQueries({ queryKey: onboardingKey }); // the page then asks for two-step first
      } else setFormError(problem(err));
      return;
    }
    if (waitingLogo) {
      setUploadingWaiting(true);
      try {
        const publicId = await uploadFile("store_logo", waitingLogo.file);
        client.setQueryData(onboardingKey, await unwrap(api.PUT("/api/v1/seller/store/logo", { body: { publicId } })));
        wait(null);
      } catch (err) {
        wait(null);
        setLogoError(`Your details are saved, but the logo didn't upload. ${uploadProblem(err)}`);
        return; // stay, so the logo can be chosen again
      } finally {
        setUploadingWaiting(false);
      }
    }
    guard.release();
    onDone();
  };

  const categoryList = categories.data ?? [];
  return (
    <StepCard
      step="details"
      title="Tell buyers about your store"
      intro="Your store name becomes your store's web address. You can change everything else later."
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        {formError && <FormError>{formError}</FormError>}
        <FormField
          label="Store name"
          leadingIcon="store"
          maxLength={40}
          autoComplete="organization"
          placeholder="e.g. SoundCraft Audio"
          value={form.name}
          onChange={set("name")}
          error={errors.name}
          disabled={nameLocked}
          id={fieldId("name")}
          helper={
            nameLocked ? (
              <span>
                Your store name can't change after submitting.{" "}
                <Link to="/info/contact" className="underline">
                  Contact us
                </Link>{" "}
                to rename it.
              </span>
            ) : (
              "3 to 40 characters. It can't change after you submit."
            )
          }
        />
        <LogoPicker o={o} name={form.name} waiting={waitingLogo} onWait={wait} error={logoError} setError={setLogoError} />
        <SelectField
          label="What does your store sell?"
          value={form.category}
          onChange={set("category")}
          error={errors.category ?? (categories.isError ? "We couldn't load the categories. Reload the page to try again." : undefined)}
          id={fieldId("category")}
          disabled={categories.isPending}
        >
          <option value="" disabled>
            {categories.isPending ? "Loading…" : "Choose a category"}
          </option>
          {categoryList.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Description (optional)"
          rows={4}
          maxLength={1000}
          placeholder="What makes your store special? Buyers see this on your store page."
          value={form.description}
          onChange={set("description")}
          error={errors.description}
          id={fieldId("description")}
          helper={`${form.description.length.toLocaleString("en-US")} / 1,000`}
        />
        <FormField
          label="Ships from"
          leadingIcon="map-pin"
          maxLength={100}
          autoComplete="address-level2"
          placeholder="e.g. Quezon City"
          value={form.shipsFrom}
          onChange={set("shipsFrom")}
          error={errors.shipsFrom}
          id={fieldId("shipsFrom")}
          helper="The city your orders leave from. Buyers see it on your products."
        />
        <StepActions>
          <Button type="submit" variant="primary" size="l" trailingIcon="arrow-right" busy={save.isPending || uploadingWaiting} className="max-sm:w-full">
            Continue to verification
          </Button>
        </StepActions>
      </form>
      {guard.modal}
    </StepCard>
  );
}

/**
 * The store logo: a square picture next to "Upload logo". Once the store exists it's uploaded at once (Cloudinary,
 * then PUT /seller/store/logo); before that it waits for the first save. JPG, PNG or WebP up to 5 MB.
 */
type Waiting = { file: File; url: string };

function LogoPicker({ o, name, waiting, onWait, error, setError }: { o: Onboarding; name: string; waiting: Waiting | null; onWait: (f: File | null) => void; error: string; setError: (e: string) => void }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const url = waiting?.url ?? o.store?.logoUrl ?? null;
  const helpId = useId();

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (!o.store) {
      const early = fileProblem(file, LOGO);
      if (early) return setError(early);
      onWait(file);
      return;
    }
    setBusy("upload");
    try {
      const publicId = await uploadFile("store_logo", file);
      client.setQueryData(onboardingKey, await unwrap(api.PUT("/api/v1/seller/store/logo", { body: { publicId } })));
    } catch (err) {
      setError(uploadProblem(err));
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setError("");
    if (!o.store?.logoUrl) return onWait(null);
    setBusy("remove");
    try {
      client.setQueryData(onboardingKey, await unwrap(api.DELETE("/api/v1/seller/store/logo")));
    } catch (err) {
      setError(uploadProblem(err));
    } finally {
      setBusy(null);
    }
  };

  const initials = name.trim() ? name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "";
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={`${helpId}-label`} aria-describedby={helpId}>
      <p id={`${helpId}-label`} className="type-label-s text-text-primary">
        Logo (optional)
      </p>
      <div className="flex items-center gap-4">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-bg-muted type-heading-h4 text-text-secondary">
          {url ? <img src={url} alt="Your store logo" className={SQUARE_PHOTO} /> : initials || <Icon name="store" size={24} />}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="s" icon="plus" busy={busy === "upload"} disabled={busy === "remove"} onClick={() => input.current?.click()}>
            {busy === "upload" ? "Uploading…" : url ? "Change logo" : "Upload logo"}
          </Button>
          {url && (
            <Button variant="ghost" size="s" busy={busy === "remove"} disabled={busy === "upload"} onClick={() => void remove()}>
              Remove
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = ""; // choosing the same file again still counts
          }}
        />
      </div>
      <p id={helpId} className={error ? "flex items-center gap-1.5 type-body-xs text-text-danger" : "type-body-xs text-text-secondary"}>
        {error ? (
          <>
            <Icon name="circle-x" size={14} className="shrink-0" />
            {error}
          </>
        ) : (
          `${formatList(LOGO.formats)} · max 5 MB · a square picture works best`
        )}
      </p>
    </div>
  );
}

