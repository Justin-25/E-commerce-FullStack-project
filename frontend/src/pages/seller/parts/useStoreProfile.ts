import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { problem } from "@/pages/account/security/securityApi";
import { onboardingKey, useOnboardingChange } from "../onboarding/onboardingApi";
import { checkDetails, type DetailsField, type DetailsForm, type Errors, type SellerStore } from "../onboarding/onboardingState";

const ORDER: DetailsField[] = ["name", "category", "description", "shipsFrom"];

const profileForm = (store: SellerStore | null): DetailsForm => ({
  name: store?.name ?? "",
  category: store?.category?.slug ?? "",
  description: store?.description ?? "",
  shipsFrom: store?.shipsFrom ?? ""
});

/**
 * The store's public profile (name, category, description, ships from), as onboarding step 1 and Store settings edit
 * it: PUT /seller/store. The form's own checks first (the API's rules and words), then whatever the API still
 * refuses lands next to its field (a taken name) or above the form.
 */
export function useStoreProfile(store: SellerStore | null) {
  const client = useQueryClient();
  const formId = useId();
  const initial = profileForm(store);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors<DetailsField>>({});
  const [formError, setFormError] = useState("");
  const changed = ORDER.some((k) => form[k] !== initial[k]);

  const save = useOnboardingChange((f: DetailsForm) =>
    unwrap(api.PUT("/api/v1/seller/store", { body: { name: f.name.trim(), category: f.category, description: f.description.trim() || null, shipsFrom: f.shipsFrom.trim() } }))
  );

  const fieldId = (k: DetailsField) => `${formId}-${k}`;
  const focusFirst = (found: Errors<DetailsField>) => document.getElementById(fieldId(ORDER.find((k) => found[k]) ?? "name"))?.focus();
  const set = (k: DetailsField) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  /** Checks and saves: true once saved (the form then holds what was saved, so it counts as unchanged). */
  const submit = async (): Promise<boolean> => {
    setFormError("");
    const found = checkDetails(form);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirst(found);
      return false;
    }
    try {
      const saved = await save.mutateAsync(form);
      setForm(profileForm(saved.store)); // what the API kept (trimmed), so the form counts as unchanged again
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.fields.length) {
        const fromApi = Object.fromEntries(err.fields.map((f) => [f.path, f.message])) as Errors<DetailsField>;
        setErrors(fromApi);
        focusFirst(fromApi);
      } else if (err instanceof ApiError && err.status === 403) {
        // Two-step turned off, the store suspended…: the page shows the latest state (and why, unless it's two-step).
        await client.invalidateQueries({ queryKey: onboardingKey });
        if (err.details.reason !== "two_factor_required") setFormError(problem(err));
      } else setFormError(problem(err));
      return false;
    }
  };

  return { formId, form, errors, formError, changed, set, fieldId, submit, busy: save.isPending };
}

export type StoreProfile = ReturnType<typeof useStoreProfile>;
