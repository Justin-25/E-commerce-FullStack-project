// "Ask your data" tables like the API builds them (backend ai/sellerTools.ts, ai/adminTools.ts), with Figma's rows.
export const RUNNING_LOW = {
  id: "t2-1",
  title: "Running low",
  rows: [
    { title: "Boom Mini Speaker · Blue", detail: "6 left · about 4 days", badge: { label: "Low", tone: "warning" }, href: "/seller/products/0193b2c4-0000-7000-a000-000000000031" },
    { title: "AuraSound Pro · Sand", detail: "9 left · about 6 days", badge: { label: "Low", tone: "warning" }, href: "/seller/products/0193b2c4-0000-7000-a000-000000000032" },
    { title: "Ear cushion set", detail: "12 left · about 7 days", badge: { label: "Watch", tone: "neutral" }, href: "/seller/products/0193b2c4-0000-7000-a000-000000000033" }
  ]
};
export const LATE_SHIPPING = {
  id: "t2-1",
  title: "Late shipping · the last 7 days",
  rows: [
    { title: "Urban Threads PH", detail: "18% late · 41 packages", badge: { label: "Warn", tone: "warning" }, href: "/admin/stores/0193b2c4-0000-7000-a000-000000000101" },
    { title: "GadgetHub Manila", detail: "14% late · 63 packages", badge: { label: "Warn", tone: "warning" }, href: "/admin/stores/0193b2c4-0000-7000-a000-000000000102" },
    { title: "Casa Bella Home", detail: "9% late · 27 packages", badge: { label: "Watch", tone: "neutral" }, href: "/admin/stores/0193b2c4-0000-7000-a000-000000000103" }
  ]
};
/** A table without pages to open and without badges (marketplace_sales by region). */
export const BY_REGION = {
  id: "t2-2",
  title: "Sales by delivery region · the last 7 days",
  rows: [
    { title: "Metro Manila", detail: "₱1,204,300 · 812 orders · 61.2%" },
    { title: "Central Visayas", detail: "₱402,150 · 291 orders · 20.4%" }
  ]
};
