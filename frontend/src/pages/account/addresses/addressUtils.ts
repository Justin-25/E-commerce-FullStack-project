import type { components } from "@/api/schema";

export type Address = components["schemas"]["Address"];
export type AddressInput = components["schemas"]["AddressInput"];
export type Region = AddressInput["region"];

/**
 * The API's 18 regions, in its order, with the names people know. A Record, so a region the API adds or renames is a
 * compile error here instead of a missing option.
 */
const REGION_NAMES: Record<Region, string> = {
  NCR: "Metro Manila (NCR)",
  CAR: "Cordillera (CAR)",
  "Ilocos Region": "Ilocos Region",
  "Cagayan Valley": "Cagayan Valley",
  "Central Luzon": "Central Luzon",
  CALABARZON: "CALABARZON",
  MIMAROPA: "MIMAROPA",
  "Bicol Region": "Bicol Region",
  "Western Visayas": "Western Visayas",
  "Negros Island Region": "Negros Island Region",
  "Central Visayas": "Central Visayas",
  "Eastern Visayas": "Eastern Visayas",
  "Zamboanga Peninsula": "Zamboanga Peninsula",
  "Northern Mindanao": "Northern Mindanao",
  "Davao Region": "Davao Region",
  SOCCSKSARGEN: "SOCCSKSARGEN",
  Caraga: "Caraga",
  BARMM: "Bangsamoro (BARMM)"
};
export const REGIONS = Object.entries(REGION_NAMES).map(([value, name]) => ({ value: value as Region, name }));
export const isRegion = (v: string): v is Region => v in REGION_NAMES;
/** Metro Manila has no province: the form hides the field and the API stores none. */
export const hasProvince = (region: string) => region !== "NCR";

/** Like the API: "0917 123 4567", "+63 917-123-4567", "639171234567" → "+639171234567"; anything else → null. */
export function normalizePhone(raw: string): string | null {
  const m = /^(?:\+?63|0)?(9\d{9})$/.exec(raw.replace(/[\s().-]/g, ""));
  return m ? `+63${m[1]}` : null;
}

/** "+639175550142" → "0917 555 0142", the way people write it (Figma). */
export function formatPhone(stored: string): string {
  const m = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(stored);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : stored;
}

/** "Bel-Air" → "Brgy. Bel-Air"; "Brgy. 669" and "Barangay San Roque" stay as typed. */
export const barangayText = (b: string) => (/^(brgy\.?|barangay)\s/i.test(b) ? b : `Brgy. ${b}`);

/** Figma's three lines: who and the number; street and barangay; city, province (or Metro Manila) and postal code. */
export function addressLines(a: Address): [string, string, string] {
  return [`${a.fullName} · ${formatPhone(a.phone)}`, `${a.street}, ${barangayText(a.barangay)}`, `${a.city}, ${a.province ?? "Metro Manila"} ${a.postalCode}`];
}

/** The card's title: the label, or the city when there's none. */
export const addressTitle = (a: Address) => a.label || a.city;

export type AddressForm = { label: string; fullName: string; phone: string; region: string; province: string; city: string; barangay: string; street: string; postalCode: string };
export type FieldName = keyof AddressForm;
export type AddressErrors = Partial<Record<FieldName, string>>;

export const emptyForm: AddressForm = { label: "", fullName: "", phone: "", region: "", province: "", city: "", barangay: "", street: "", postalCode: "" };
export const formFrom = (a: Address): AddressForm => ({ ...a, label: a.label ?? "", province: a.province ?? "", phone: formatPhone(a.phone) });

const needs = (value: string, label: string, min: number, max: number) => {
  const v = value.trim();
  if (v.length < min) return `Enter the ${label}`;
  if (v.length > max) return `Use ${max} characters or fewer`;
  return undefined;
};

/** The API's rules (addresses.schemas.ts), with its messages, checked before sending. The API checks again. */
export function validate(f: AddressForm): AddressErrors {
  const errors: AddressErrors = {
    label: f.label.trim().length > 30 ? "Use 30 characters or fewer" : undefined,
    fullName: needs(f.fullName, "full name", 2, 100),
    phone: !f.phone.trim() ? "Enter a mobile number" : normalizePhone(f.phone) ? undefined : "Enter a Philippine mobile number, e.g. 0917 123 4567",
    region: isRegion(f.region) ? undefined : "Choose a region",
    province: hasProvince(f.region) && isRegion(f.region) ? needs(f.province, "province", 1, 100) : undefined,
    city: needs(f.city, "city or municipality", 2, 100),
    barangay: needs(f.barangay, "barangay", 1, 100),
    street: needs(f.street, "house number, street and building", 3, 255),
    postalCode: /^\d{4}$/.test(f.postalCode.trim()) ? undefined : "Use the 4-digit postal code"
  };
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as AddressErrors;
}

/** What the API gets: trimmed, no province in Metro Manila, an empty label as none. */
export function toInput(f: AddressForm): AddressInput {
  return {
    label: f.label.trim() || null,
    fullName: f.fullName.trim(),
    phone: f.phone.trim(),
    region: f.region as Region,
    province: hasProvince(f.region) ? f.province.trim() : null,
    city: f.city.trim(),
    barangay: f.barangay.trim(),
    street: f.street.trim(),
    postalCode: f.postalCode.trim()
  };
}
