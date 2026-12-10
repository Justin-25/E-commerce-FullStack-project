import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/pages/auth/parts";
import { uploadFile, uploadProblem } from "@/seller/uploads";
import { LogoPicker, StoreProfileFields, type Waiting } from "../parts/StoreProfileFields";
import { useStoreProfile } from "../parts/useStoreProfile";
import { onboardingKey } from "./onboardingApi";
import { StepActions, StepCard } from "./OnboardingParts";
import { useLeaveGuard } from "./useLeaveGuard";
import type { Onboarding } from "./onboardingState";

/**
 * Step 1, "Store details": name, logo, what it sells, a description and where orders ship from. The first save
 * creates the draft store (PUT /seller/store). The name becomes the store's web address, so the API keeps it unique
 * and locks it once the store is submitted.
 */
export function DetailsStep({ o, onDone }: { o: Onboarding; onDone: () => void }) {
  const store = o.store;
  const client = useQueryClient();
  const p = useStoreProfile(store);
  // Before the store exists, a chosen logo waits here (with a preview link to this device's copy) and is uploaded
  // right after the first save.
  const [waitingLogo, setWaitingLogo] = useState<Waiting | null>(null);
  const wait = (file: File | null) =>
    setWaitingLogo((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return file ? { file, url: URL.createObjectURL(file) } : null;
    });
  const [logoError, setLogoError] = useState("");
  const [uploadingWaiting, setUploadingWaiting] = useState(false);
  const changed = p.changed || waitingLogo !== null;
  const guard = useLeaveGuard(changed);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!changed && o.steps.storeDetails) return onDone();
    if (!(await p.submit())) return;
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

  return (
    <StepCard
      step="details"
      title="Tell buyers about your store"
      intro="Your store name becomes your store's web address. You can change everything else later."
    >
      <form id={p.formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        {p.formError && <FormError>{p.formError}</FormError>}
        <StoreProfileFields
          p={p}
          nameLocked={store !== null && store.status !== "DRAFT"}
          logo={<LogoPicker store={store} name={p.form.name} waiting={waitingLogo} onWait={wait} error={logoError} setError={setLogoError} />}
        />
        <StepActions>
          <Button type="submit" variant="primary" size="l" trailingIcon="arrow-right" busy={p.busy || uploadingWaiting} className="max-sm:w-full">
            Continue to verification
          </Button>
        </StepActions>
      </form>
      {guard.modal}
    </StepCard>
  );
}
