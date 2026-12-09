import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { safeNext } from "@/auth/authUtils";
import { ApiError, api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { SelectField } from "@/components/ui/SelectField";
import { FormError } from "@/pages/auth/parts";
import { LoadError } from "../security/parts";
import { problem } from "../security/securityApi";
import { addressesKey, PHONE_BAR, useAddresses } from "./addressesApi";
import { emptyForm, formFrom, hasProvince, REGIONS, toInput, validate, type Address, type AddressErrors, type AddressForm, type FieldName } from "./addressUtils";

const LIST = "/account/addresses";
/** Where the form goes back to: the list, or the page that sent the shopper here (`?next=/checkout`: "Add a new address" at checkout). */
function useBack() {
  const [params] = useSearchParams();
  const to = safeNext(params.get("next"), LIST);
  return { to, label: to.startsWith("/checkout") ? "Checkout" : "Addresses" };
}

/**
 * /account/addresses/new and /account/addresses/{id}/edit (Figma "Add Address", "Edit Address"). Its own page (decided
 * 2026-12-04): room for nine fields, and the phone's Back works. The API's rules are checked first, with its messages,
 * next to each field; whatever the API still refuses lands next to its field too. From checkout (`?next=/checkout`),
 * saving goes back there with the new address chosen.
 */
export default function AddressFormPage() {
  const { id } = useParams();
  const back = useBack();
  const list = useAddresses();
  const editing = id ? list.data?.find((a) => a.id === id) : undefined;

  if (id && list.isPending) return <Frame title="Edit address" />;
  if (id && list.isError) return <Frame title="Edit address"><LoadError what="this address" onRetry={() => void list.refetch()} /></Frame>;
  if (id && !editing) {
    return (
      <Frame title="Edit address">
        <div className="flex flex-col items-start gap-3 rounded-xl border border-border-default bg-bg-page p-6">
          <p className="type-body-s text-text-secondary">This address doesn't exist anymore. It may have been removed in another tab.</p>
          <ButtonLink to={back.to} variant="outline" size="s">
            Back to {back.label.toLowerCase()}
          </ButtonLink>
        </div>
      </Frame>
    );
  }
  // `key`: a different address (or a new one) starts from its own values.
  return <AddressEditor key={id ?? "new"} address={editing} firstAddress={!id && list.data?.length === 0} />;
}

function Frame({ title, children }: { title: string; children?: ReactNode }) {
  const back = useBack();
  return (
    <>
      <title>{`${title} · Vendora`}</title>
      {/* Phones: the back arrow beside the title, like the list and Sign-in & security; desktop: "‹ Addresses" above it (Figma). */}
      <div className="flex items-center gap-1 lg:flex-col lg:items-start lg:gap-3">
        <Link to={back.to} className="flex shrink-0 items-center gap-1.5 rounded-md type-label-s text-text-primary hover:underline max-lg:-ml-2.5 max-lg:size-10 max-lg:justify-center max-lg:rounded-full max-lg:hover:bg-bg-muted" aria-label={`Back to ${back.label}`}>
          <Icon name="chevron-left" size={16} className="max-lg:size-5" />
          <span className="max-lg:hidden">{back.label}</span>
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="type-heading-h4 text-text-primary lg:type-heading-h1">{title}</h1>
          <p className="hidden type-body-s text-text-secondary lg:block">Riders deliver here and call the mobile number.</p>
        </div>
      </div>
      {children}
    </>
  );
}

function AddressEditor({ address, firstAddress }: { address: Address | undefined; firstAddress: boolean }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const back = useBack();
  const formId = useId();
  const [form, setForm] = useState<AddressForm>(() => (address ? formFrom(address) : emptyForm));
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<AddressErrors>({});
  const [formError, setFormError] = useState("");

  const save = useMutation({
    mutationFn: () => {
      const body = toInput(form);
      return address
        ? unwrap(api.PUT("/api/v1/addresses/{id}", { params: { path: { id: address.id } }, body }))
        : unwrap(api.POST("/api/v1/addresses", { body: { ...body, isDefault } }));
    },
    onSuccess: async ({ address: saved }) => {
      await client.invalidateQueries({ queryKey: addressesKey });
      // Back at checkout, the address just saved is the one used.
      void navigate(back.to, back.to === LIST ? undefined : { state: { addressId: saved.id } });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.fields.length) {
        const found = Object.fromEntries(err.fields.map((f) => [f.path, f.message])) as AddressErrors;
        setErrors(found);
        focusFirst(found);
      } else setFormError(problem(err)); // 10 addresses already, can't reach Vendora…
    }
  });

  const ORDER: FieldName[] = ["label", "fullName", "phone", "region", "province", "city", "barangay", "street", "postalCode"];
  const fieldId = (name: FieldName) => `${formId}-${name}`;
  const focusFirst = (found: AddressErrors) => document.getElementById(fieldId(ORDER.find((f) => found[f]) ?? "label"))?.focus();
  const set = (name: FieldName) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setErrors((x) => ({ ...x, [name]: undefined }));
  };
  const props = (name: FieldName) => ({
    value: form[name],
    onChange: set(name),
    error: errors[name],
    id: fieldId(name)
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    save.mutate();
  };

  const label = address ? "Save changes" : "Save address";
  return (
    <Frame title={address ? "Edit address" : "Add an address"}>
      {/* Phones: a field moved into view (by focus) stops above the Save bar and the tab bar, not behind them. */}
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-border-default bg-bg-page p-4 max-lg:[&_input]:scroll-mb-48 max-lg:[&_select]:scroll-mb-48 lg:p-6">
        {formError && <FormError>{formError}</FormError>}
        <FormField label="Label (optional)" leadingIcon="tag" helper="e.g. Home, Office, Lola's house" maxLength={30} {...props("label")} />
        <div className="grid gap-4 lg:grid-cols-2">
          <FormField label="Full name" leadingIcon="user" autoComplete="name" {...props("fullName")} />
          <FormField label="Mobile number" leadingIcon="smartphone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" {...props("phone")} />
          <SelectField
            label="Region"
            leadingIcon="map-pin"
            value={form.region}
            onChange={set("region")}
            error={errors.region}
            id={fieldId("region")}
          >
            <option value="" disabled>
              Choose a region
            </option>
            {REGIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.name}
              </option>
            ))}
          </SelectField>
          {/* Metro Manila has no province (the API stores none there). */}
          {hasProvince(form.region) && <FormField label="Province" autoComplete="address-level1" {...props("province")} />}
          <FormField label="City or municipality" autoComplete="address-level2" {...props("city")} />
          <FormField label="Barangay" autoComplete="address-level3" {...props("barangay")} />
        </div>
        <FormField label="House number, street and building" leadingIcon="home" autoComplete="address-line1" {...props("street")} />
        <div className="grid gap-4 lg:grid-cols-2">
          <FormField label="Postal code" inputMode="numeric" autoComplete="postal-code" maxLength={4} {...props("postalCode")} />
        </div>
        {/* The first address is the default anyway (the API decides that). */}
        {!address && !firstAddress && <Checkbox label="Use as my default address" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />}
        <div className="flex justify-end gap-3 max-lg:hidden">
          <ButtonLink to={back.to} variant="outline">
            Cancel
          </ButtonLink>
          <Button type="submit" variant="primary" busy={save.isPending}>
            {label}
          </Button>
        </div>
      </form>
      <div className={PHONE_BAR}>
        <Button type="submit" form={formId} variant="primary" size="l" fullWidth busy={save.isPending}>
          {label}
        </Button>
      </div>
    </Frame>
  );
}
