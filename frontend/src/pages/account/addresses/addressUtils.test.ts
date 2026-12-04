import { describe, expect, it } from "vitest";
import { addressLines, barangayText, emptyForm, formatPhone, normalizePhone, REGIONS, toInput, validate, type Address } from "./addressUtils";

const office: Address = {
  id: "0193b2c4-0000-7000-8000-000000000001",
  label: "Office",
  fullName: "Maria Santos",
  phone: "+639175550142",
  region: "NCR",
  province: null,
  city: "Makati City",
  barangay: "Bel-Air",
  street: "9F, 123 Paseo de Roxas",
  postalCode: "1226",
  isDefault: false,
  createdAt: "2026-11-02T04:00:00.000Z"
};

describe("phone numbers (the API's rule)", () => {
  it.each([
    ["0917 123 4567", "+639171234567"],
    ["+63 917-123-4567", "+639171234567"],
    ["639171234567", "+639171234567"],
    ["(0917) 123.4567", "+639171234567"],
    ["9171234567", "+639171234567"],
    ["0817 123 4567", null], // not a mobile number
    ["0917 123 456", null],
    ["", null]
  ])("%s → %s", (raw, normalized) => expect(normalizePhone(raw)).toBe(normalized));

  it("shows a stored number the way people write it", () => {
    expect(formatPhone("+639175550142")).toBe("0917 555 0142");
    expect(formatPhone("something else")).toBe("something else");
  });
});

describe("the address card (Figma's three lines)", () => {
  it("names Metro Manila when there's no province, and adds Brgy. once", () => {
    expect(addressLines(office)).toEqual(["Maria Santos · 0917 555 0142", "9F, 123 Paseo de Roxas, Brgy. Bel-Air", "Makati City, Metro Manila 1226"]);
    expect(addressLines({ ...office, region: "Central Visayas", province: "Cebu", city: "Cebu City", postalCode: "6000" })[2]).toBe("Cebu City, Cebu 6000");
    expect(barangayText("Brgy. 669")).toBe("Brgy. 669");
    expect(barangayText("barangay San Roque")).toBe("barangay San Roque");
  });

  it("lists all 18 regions, Metro Manila first", () => {
    expect(REGIONS).toHaveLength(18);
    expect(REGIONS[0]).toEqual({ value: "NCR", name: "Metro Manila (NCR)" });
  });
});

describe("the form's rules (the API's, with its messages)", () => {
  it("names every missing field", () => {
    expect(validate(emptyForm)).toEqual({
      fullName: "Enter the full name",
      phone: "Enter a mobile number",
      region: "Choose a region",
      city: "Enter the city or municipality",
      barangay: "Enter the barangay",
      street: "Enter the house number, street and building",
      postalCode: "Use the 4-digit postal code"
    });
  });

  it("needs a province outside Metro Manila only, and never sends one there", () => {
    const form = { ...emptyForm, fullName: "Maria Santos", phone: "0917 555 0142", city: "Cebu City", barangay: "Lahug", street: "12 Gorordo Ave", postalCode: "6000" };
    expect(validate({ ...form, region: "Central Visayas" })).toEqual({ province: "Enter the province" });
    expect(validate({ ...form, region: "NCR" })).toEqual({});
    expect(toInput({ ...form, region: "NCR", province: "left over from before" }).province).toBeNull();
    expect(toInput({ ...form, region: "NCR", label: "  " }).label).toBeNull();
  });

  it("checks lengths and the phone format like the API", () => {
    const ok = { ...emptyForm, fullName: "M", phone: "12345", region: "NCR", city: "Makati City", barangay: "Bel-Air", street: "9F", postalCode: "12a4", label: "x".repeat(31) };
    expect(validate(ok)).toEqual({
      label: "Use 30 characters or fewer",
      fullName: "Enter the full name",
      phone: "Enter a Philippine mobile number, e.g. 0917 123 4567",
      street: "Enter the house number, street and building",
      postalCode: "Use the 4-digit postal code"
    });
  });
});
