const whole = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 749900 → "₱7,499"; 109950 → "₱1,099.50". The API counts in centavos, so money never passes through floats. */
export function peso(centavos: number): string {
  const sign = centavos < 0 ? "−" : "";
  const abs = Math.abs(centavos);
  return `${sign}₱${abs % 100 === 0 ? whole.format(abs / 100) : exact.format(abs / 100)}`;
}
