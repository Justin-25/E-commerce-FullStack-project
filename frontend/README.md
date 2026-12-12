# Vendora website (frontend)

The shopper, seller and admin website for Vendora, a Philippine multi-vendor marketplace. It talks to the API in
`../backend` (live at https://vendora-api-ys96.onrender.com).

**Stack:** React 19 · TypeScript · Vite · React Router · TanStack Query · Tailwind CSS v4 · Radix (Dialog, Tabs) ·
openapi-fetch · Vitest · Playwright + axe.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173 — /api is proxied to the backend on :4000
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server. `/dev/ui` shows every component (the UI kit). |
| `npm run build` | Type-check and build for production (`dist/`). |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint (no warnings allowed). |
| `npm test` | Unit tests (Vitest), e.g. the API client's CSRF and refresh logic. |
| `npm run test:e2e` | End-to-end tests on the production build, desktop (1440) and phone (Pixel 7), with axe accessibility checks. The API is faked in the browser, so no backend is needed. |
| `npm run api:types` | Regenerates `src/api/schema.d.ts` from `../backend/openapi/openapi.yaml`. |
| `npm run tokens` | Regenerates `src/styles/tokens.css` from `design/tokens.json`. |
| `npm run images` | Turns images exported from Figma (`design/exports/`, git-ignored) into small WebP files in `public/images/`. |

On Windows, run Vitest from PowerShell (Git Bash's drive-letter casing breaks its file matching).

## How it fits together

- **Design → code.** Figma is the source of truth. A private Figma plugin exports the design system (variables, text
  styles, shadows, icons) to JSON; `npm run tokens -- <export.json>` turns it into `design/tokens.json`, the Tailwind
  theme (`src/styles/tokens.css`) and the icon set (`src/components/icons/iconPaths.ts`). Figma's names are kept:
  the color `text/secondary` is the class `text-text-secondary`, the text style `Heading/H1` is `type-heading-h1`.
  Tailwind's own colors, radii, shadows and font sizes are switched off, so only design tokens can be used.
- **API.** Types are generated from the backend's OpenAPI file; CI fails if they're out of date, so a changed endpoint
  breaks the build instead of a page. `src/api/client.ts` adds the CSRF header to every change, retries once with a
  fresh token, and refreshes the sign-in once (shared by all requests) when the short-lived access cookie expires.
  Sign-in lives in httpOnly cookies; the website never sees a token.
- **Data.** TanStack Query, one cache key per data shape (`["me"]` is always `User | null`).
- **Signing in (F2a).** `/sign-in` shows every step the API can ask for after a right password (`?step=two-factor`,
  `google-link`, `two-factor-setup`: the same names the API's Google callback redirects with). `?next=` only accepts a
  path on this site, so the sign-in page can't be used to send people elsewhere (open redirect). The reset link's
  token comes after `#` (never sent to a server) and is removed from the address bar once read. Form errors sit next to
  their field and clear when it changes. These pages load only when opened.
- **Sign-in & security (F2b-1).** `src/pages/account/security`. Sensitive changes go through `useConfirmItsYou`: the API
  picks the proof (app code, password, or an emailed code) and refuses the change itself without it (`REAUTH_REQUIRED`);
  the page only asks at the right time. Everything on the page is cached under `["security"]`, so one change refreshes
  all of it. Every activity type must have a title (`ACTIVITY`), or the build fails.
- **Two-step verification (F2b-2).** The QR code is drawn on the page (`uqr`), because it holds the secret; the secret and
  the backup codes stay in memory, never in the address, the browser's history or storage. Set-up asks the API once per
  visit, since asking again replaces the secret behind the QR code on screen.
- **Delete account (F2b-3).** What's in the way (unfinished orders or refunds, a store) is shown first, before anything is
  asked; then "Confirm it's you"; then the red Modal with what goes and what stays, filled from the API's preview (this
  account's reviews and store set-up). If the API still refuses at the last click (an order placed in another tab), the
  page shows what's in the way now. Afterwards a full page load to Home forgets everything kept in memory, and Home shows
  the result once (the masked address waits in sessionStorage for that one load).
- **Addresses (F2c-1).** `src/pages/account/addresses`: the list, and the form on its own page (nine fields, and the phone's
  Back works). The form checks the API's rules first, with the API's own messages, next to each field; anything the API
  still refuses lands next to its field too. Region is a real `<select>` of the API's 18 regions (`SelectField`, styled
  like FormField); Metro Manila has no province, so that field hides. Phones get the main button in a bar above the tab
  bar, and fields scroll into view above it. At 10 addresses (the API's limit) Add explains instead of opening a form.
- **Pages opened from emails (F2c-2).** `/unsubscribe?token=…` does nothing on opening, only on its button: email
  security scanners open links by themselves. `/account/two-step-reset#token=…` sits with the sign-in pages, not behind
  sign-in (people open it signed out); the token is read once and taken out of the address bar, and afterwards
  "Sign in" loads the sign-in page fresh, since the reset ended every sign-in.
- **Home and the product card (F3a).** `src/pages/home`, `src/components/catalog`. Home's sections come from one cached
  `GET /home`; the hero, trust strip, AI band and seller band are fixed and show at once. The product card is a link
  that covers the whole card, with the wishlist heart as a separate button on top; the heart changes at once and
  changes back if saving fails (signed out, it opens sign in). Desktop, tablet (768) and phone each follow their own
  Figma layout. Photos: the plugin exports the originals, `npm run images` turns them into WebP
  (`public/images/products/*.webp`, about 12–95 KB each instead of 0.9–1.5 MB).
- **Search (F3b).** `src/pages/search`. Every choice lives in the address (`/search?q=…&category=…&max=7500&sort=…`),
  so header links, Back, reloads and shared links show the same results; `searchState.ts` reads it (dropping anything
  the API would refuse) and builds the API query (prices are pesos in the address, centavos for the API). One cache key
  per query, `["search", query]`, shared by desktop pages, the phone's Load more pages and the filter sheet's live
  count. Desktop filters search at once; the phone/tablet sheet changes a draft until "Show N results". Ticking a
  sub-category narrows its ticked parent, and ticking the parent widens again. Phones keep the number of loaded pages
  in the address, so Back from a product shows the same list. The e2e tests search a 60-product fake
  (`e2e/fakeSearch.ts`) that refuses the same queries the real API refuses.
- **Product page (F3c).** `src/pages/product`. One request for the product, then its reviews and "Customers also
  bought" on their own, each under its own cache key (`["product", id]`, `[…, "reviews", {rating, sort, page}]`,
  `[…, "related"]`). The option shown is in the address (`?variant=`, replaced rather than added to history), so a
  shared link opens it; price, stock and free delivery follow that option. When a deal's countdown ends, the page asks
  for the product again so the normal price comes back. Desktop has tabs and review page numbers; phones have
  sections that open and "Show more reviews". "Report this listing" sends a reason, a note and optionally one of the
  shopper's own orders with this item (found by searching their orders for the title; the server checks it again).
- **Cart and checkout (F4).** `src/cart`, `src/pages/cart`, `src/pages/checkout`. A guest's cart lives in the browser and
  joins the account's cart at sign-in. The API prices every choice at checkout, so the page never does its own sums.
  Each checkout has one `Idempotency-Key`, so a double click, a retry or a reload gets the same order. After paying on
  PayMongo's page, the website asks the API every 3 seconds until the payment is settled.
- **Seller Center (F6).** `src/pages/seller`. Becoming a seller, store settings, products, orders, payouts and the
  dashboard. Photos and documents go straight from the browser to Cloudinary with an upload ticket from the API. Days
  and deadlines are Philippine time wherever the seller is.
- **Admin (F7).** `src/pages/admin`. The menu only shows what the admin's roles can open, and the API checks the role
  again on every request. Decisions ask in a Modal first, and the important ones also need "Confirm it's you".
- **Vendora AI (F5).** `src/assistant`. One chat panel for shoppers, sellers and admins (`useAssistantPanel`), each with
  its own chat. Answers arrive word by word (`stream.ts`); `answerText.ts` turns the text into pieces React draws, so an
  answer can never put HTML or an outside link on the page. Cards and tables come from the API's data, not from the
  text. When the API says the assistant is off, the panel says it isn't available yet.
- **Buttons that need an account** (hearts, Follow, Report) use `useSignedInAction`: just after a page loads it isn't
  known yet who's there, so they wait for the answer instead of treating everyone as signed out.
- **Routes and layouts.** `src/app/router.tsx` lists every page with the layout around it: store (header, footer,
  phone tab bar), account, checkout, sign-in, seller onboarding, Seller Center and Admin. Guards only decide what to
  show; the API checks every request itself.
- **Components.** `src/components/ui` are our own components matching Figma; Radix supplies the hard behavior
  (focus trap, Escape, arrow keys). One shared `Modal` handles confirmations and results; form errors stay inline.
- **Motion.** Calm and short (150–400 ms, ease-out, only opacity and transform), and nothing moves when the visitor
  asks for reduced motion.

## Live on Vercel (F1b)

https://vendora-ph-chi.vercel.app, on Vercel's free plan. `vercel.json` is the whole setup:

- **`/api/*` goes to the API on Render**, so the website and the API share one address: the sign-in cookies are
  first-party and no CORS is needed. Vercel adds a secret header to those requests (`x-vendora-proxy`, from the
  `WEB_PROXY_SECRET` setting on Vercel and Render), so the API trusts the visitor address Vercel reports and nobody
  else's. Vercel's CDN doesn't cache API answers (seller visit counts and rate limits need every request).
- **Deep links work:** any other address that isn't a file gets `index.html` (the app's router takes over); a missing
  file under `/assets` or `/images` is a real 404.
- **Security headers** on every page: a Content-Security-Policy (only this site's scripts; images also from
  Cloudinary; no framing), nosniff, a strict referrer policy and no camera/microphone/location. `vite preview` sends
  the same headers, so the end-to-end tests run under the production policy.
- Built files under `/assets` have hashed names and are cached for a year.

**How it goes live:** push to `main` → CI (types, lint, unit and end-to-end tests, build) → the deploy job builds with
the Vercel CLI and deploys, then `npm run check:live` and the API's visitor-address check run against the live site.
Vercel's own Git deploys are off (`git.deploymentEnabled: false`), so nothing goes live without passing CI.

**The free API sleeps** after 15 idle minutes; the first request then takes about 30 seconds (Vercel waits up to 120).
If a request waits more than 5 seconds and the API hasn't answered in the last 14 minutes, a notice says the server is
waking up, and it leaves when the answer comes (`src/api/serverWake.ts`).

## Folders

```
src/api          generated API types + the fetch client
src/app          providers, router, query client
src/assistant    Vendora AI: the chat panel, "Ask your data"
src/auth         who's signed in, page guards, sign out
src/cart         the cart, also for guests, and the Add to cart buttons
src/catalog      categories and the wishlist hearts
src/components   icons, ui (base components), layout (page shells), brand (logo)
src/lib          small shared helpers (money, dates, class names)
src/pages        pages (dev/UiKit is the component gallery)
src/seller       uploads from Seller Center
src/styles       tokens.css (generated) + global styles and animations
design/          tokens.json (generated from the Figma export)
e2e/             Playwright tests and the in-browser fake API
scripts/         design tokens, images, and the check of the live site
```
