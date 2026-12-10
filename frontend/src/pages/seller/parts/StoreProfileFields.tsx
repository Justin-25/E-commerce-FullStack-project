import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api, unwrap } from "@/api/client";
import { useCategories } from "@/catalog/useCategories";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { SQUARE_PHOTO } from "@/lib/photo";
import { fileProblem, formatList, uploadFile, uploadProblem, UPLOAD_RULES } from "@/seller/uploads";
import { onboardingKey } from "../onboarding/onboardingApi";
import type { SellerStore } from "../onboarding/onboardingState";
import type { StoreProfile } from "./useStoreProfile";

const LOGO = UPLOAD_RULES.store_logo;

/**
 * The profile's fields, the same in onboarding step 1 and Store settings: name (locked once submitted: the API
 * answers name_locked), the logo (`logo`, a LogoPicker), what it sells (top-level categories), a description and the
 * city orders ship from. `disabled`: a suspended or rejected store can look but not change anything.
 */
export function StoreProfileFields({ p, logo, nameLocked, disabled = false }: { p: StoreProfile; logo: ReactNode; nameLocked: boolean; disabled?: boolean }) {
  const categories = useCategories();
  return (
    <>
      <FormField
        label="Store name"
        leadingIcon="store"
        maxLength={40}
        autoComplete="organization"
        placeholder="e.g. SoundCraft Audio"
        value={p.form.name}
        onChange={p.set("name")}
        error={p.errors.name}
        disabled={nameLocked || disabled}
        id={p.fieldId("name")}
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
      {logo}
      <SelectField
        label="What does your store sell?"
        value={p.form.category}
        onChange={p.set("category")}
        error={p.errors.category ?? (categories.isError ? "We couldn't load the categories. Reload the page to try again." : undefined)}
        id={p.fieldId("category")}
        disabled={categories.isPending || disabled}
      >
        <option value="" disabled>
          {categories.isPending ? "Loading…" : "Choose a category"}
        </option>
        {(categories.data ?? []).map((c) => (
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
        value={p.form.description}
        onChange={p.set("description")}
        error={p.errors.description}
        disabled={disabled}
        id={p.fieldId("description")}
        helper={`${p.form.description.length.toLocaleString("en-US")} / 1,000`}
      />
      <FormField
        label="Ships from"
        leadingIcon="map-pin"
        maxLength={100}
        autoComplete="address-level2"
        placeholder="e.g. Quezon City"
        value={p.form.shipsFrom}
        onChange={p.set("shipsFrom")}
        error={p.errors.shipsFrom}
        disabled={disabled}
        id={p.fieldId("shipsFrom")}
        helper="The city your orders leave from. Buyers see it on your products."
      />
    </>
  );
}

/** A logo chosen before the store exists, with a preview link to this device's copy. */
export type Waiting = { file: File; url: string };

/**
 * The store logo: a square picture next to "Upload logo". Once the store exists it's uploaded at once (Cloudinary,
 * then PUT /seller/store/logo); before that (onboarding's first save) it waits in `waiting`. JPG, PNG or WebP up to 5 MB.
 */
export function LogoPicker({
  store,
  name,
  waiting = null,
  onWait,
  error,
  setError,
  disabled = false
}: {
  store: SellerStore | null;
  name: string;
  waiting?: Waiting | null;
  onWait?: (f: File | null) => void;
  error: string;
  setError: (e: string) => void;
  disabled?: boolean;
}) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const url = waiting?.url ?? store?.logoUrl ?? null;
  const helpId = useId();

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (!store) {
      const early = fileProblem(file, LOGO);
      if (early) return setError(early);
      onWait?.(file);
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
    if (!store?.logoUrl) return onWait?.(null);
    setBusy("remove");
    try {
      client.setQueryData(onboardingKey, await unwrap(api.DELETE("/api/v1/seller/store/logo")));
    } catch (err) {
      setError(uploadProblem(err));
    } finally {
      setBusy(null);
    }
  };

  const hint = !error && !disabled ? `${formatList(LOGO.formats)} · max 5 MB · a square picture works best` : ""; // no hint where nothing can be uploaded
  const initials = name.trim() ? name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "";
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={`${helpId}-label`} aria-describedby={error || hint ? helpId : undefined}>
      <p id={`${helpId}-label`} className="type-label-s text-text-primary">
        Logo (optional)
      </p>
      <div className="flex items-center gap-4">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-bg-muted type-heading-h4 text-text-secondary">
          {url ? <img src={url} alt="Your store logo" className={SQUARE_PHOTO} /> : initials || <Icon name="store" size={24} />}
        </span>
        {!disabled && (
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
        )}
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
      {(error || hint) && (
        <p id={helpId} className={error ? "flex items-center gap-1.5 type-body-xs text-text-danger" : "type-body-xs text-text-secondary"}>
          {error ? (
            <>
              <Icon name="circle-x" size={14} className="shrink-0" />
              {error}
            </>
          ) : (
            hint
          )}
        </p>
      )}
    </div>
  );
}
