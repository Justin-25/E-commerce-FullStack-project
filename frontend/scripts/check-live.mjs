// Checks the live website (F1b), read-only:   npm run check:live -- https://vendora-ph-chi.vercel.app
//
// Runs after every website deploy (frontend-ci.yml) and by hand. It only reads: pages, one public API list, and the
// CSRF cookie (a GET that stores nothing on the server). Exit code 1 if anything is wrong.
const site = process.argv[2]?.replace(/\/+$/, "");
if (!site || !/^https:\/\/[a-z0-9.-]+$/i.test(site)) {
  console.error("Give the website's https address, e.g. npm run check:live -- https://vendora-ph-chi.vercel.app");
  process.exit(1);
}

let failed = 0;
const check = (ok, what, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${what}${!ok && detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};
// The API may be asleep (Render's free plan): Vercel waits up to 120 s for it, so API calls get 120 s here too.
const get = (path, ms = 30_000) => fetch(`${site}${path}`, { redirect: "manual", signal: AbortSignal.timeout(ms) });
const nocache = () => Math.random().toString(36).slice(2);

// 1. The page, with the security headers from vercel.json.
const home = await get("/");
const html = await home.text();
check(home.status === 200 && html.includes('<div id="root">'), "the website loads", `status ${home.status}`);
const csp = home.headers.get("content-security-policy") ?? "";
check(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"), "Content-Security-Policy is sent", csp || "missing");
check(home.headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
check(/max-age=\d{7,}/.test(home.headers.get("strict-transport-security") ?? ""), "HTTPS is enforced (HSTS)", home.headers.get("strict-transport-security") ?? "missing");

// 2. Addresses only the app knows (links in emails, a refresh on a deep page) open the app, not a 404.
for (const path of ["/orders/VD-21458", "/reset-password", "/seller/products"]) {
  const res = await get(path);
  check(res.status === 200 && (await res.text()).includes('<div id="root">'), `${path} opens the app`, `status ${res.status}`);
}
// …while a file that doesn't exist is a real 404 (an old script must not be answered with the page's HTML).
check((await get(`/assets/missing-${nocache()}.js`)).status === 404, "a missing file under /assets is a 404");

// 3. The API through the website: same address, so the sign-in cookies are first-party.
const path = `/api/v1/categories?check=${nocache()}`;
const first = await get(path, 120_000);
const body = await first.json().catch(() => null);
check(first.status === 200 && Array.isArray(body?.categories) && body.categories.length > 0, "the API answers through the website", `status ${first.status}`);
// Answers come from the API every time, not from Vercel's CDN (visit counts and rate limits need every request).
const again = await get(path, 120_000);
check(again.headers.get("x-vercel-cache") !== "HIT", "Vercel doesn't cache API answers", `x-vercel-cache: ${again.headers.get("x-vercel-cache")}`);
const csrf = await get("/api/v1/auth/csrf", 120_000);
const cookies = csrf.headers.getSetCookie().join("; ");
check(csrf.status === 200 && /__Host-vd_csrf=/.test(cookies) && !/domain=/i.test(cookies), "the CSRF cookie is set for the website's own address", `status ${csrf.status}`);

console.log(failed ? `\n${failed} check(s) failed.` : "\nThe live website looks right.");
process.exit(failed ? 1 : 0);
