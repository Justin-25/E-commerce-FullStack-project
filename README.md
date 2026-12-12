# Vendora

[![Backend CI](https://github.com/Justin-25/E-commerce-FullStack-project/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/Justin-25/E-commerce-FullStack-project/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/Justin-25/E-commerce-FullStack-project/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/Justin-25/E-commerce-FullStack-project/actions/workflows/frontend-ci.yml)

An online marketplace for the Philippines, where many independent sellers share one shop. Shoppers buy from several
stores in one checkout, sellers run their store in Seller Center, and admins keep the marketplace safe.

**Live site: https://vendora-ph-chi.vercel.app**

> Vendora is a portfolio project. The stores and products are sample data, payments run in test mode, and nothing is
> delivered. The API runs on a free server that sleeps when nobody visits, so the first products can take up to a
> minute to show.

![Vendora's home page with a hero banner, search bar and categories](docs/screenshots/home.webp)

## What you can do

**Shoppers**
- Search with typo tolerance, filters and sorting; every search has its own address you can share.
- See deals with a live countdown, options with their own price and stock, and reviews that only buyers can write, after delivery.
- Fill a cart as a guest, then check out from several stores at once with GCash, Maya, card or cash on delivery.
- Track each package, confirm delivery, cancel within an hour, buy again and write reviews.
- Sign in with email or Google, turn on two-step verification, and see and sign out your devices.

**Sellers**
- Apply to open a store, with ID and business documents.
- Manage products with photos, options, stock and timed deals.
- Ship or cancel orders, print packing slips and export orders to CSV.
- See sales, visits and what needs attention, and follow every payout.

**Admins** (Support, Finance and Moderation roles)
- Approve stores, check payout accounts, and handle payouts and refunds.
- Suspend users and stores, review reported listings, and read the audit log.

**Vendora AI** answers questions about products and orders for shoppers, and about sales, stock and shipping for
sellers and admins. It is built and tested with scripted answers, but it is switched off on the live site because the
Claude API is a paid service. The chat there says it isn't available yet.

## Screenshots

The shopper pages are from the live site. Checkout, orders, Seller Center, Admin and the AI answers show the real pages
with sample data.

| Product page with a running deal | Search with filters |
| --- | --- |
| ![Product page: photo, price, countdown, options and delivery](docs/screenshots/product.webp) | ![Search results for headphones with filters on the left](docs/screenshots/search.webp) |
| **Checkout from two stores** | **Tracking a package** |
| ![Checkout: address, delivery per store and the order summary](docs/screenshots/checkout.webp) | ![Order page: progress, timeline and payment](docs/screenshots/order.webp) |
| **Seller Center** | **Seller payouts** |
| ![Seller dashboard: sales, orders, visits, rating and a chart](docs/screenshots/seller-dashboard.webp) | ![Payouts: balance, account and history](docs/screenshots/seller-payouts.webp) |
| **Admin overview** | **Approving a store** |
| ![Admin dashboard: marketplace sales, orders per day and waiting work](docs/screenshots/admin-overview.webp) | ![Seller approvals: the queue beside one application and its checks](docs/screenshots/admin-approvals.webp) |
| **Vendora AI for shoppers** (sample answer) | **Ask your data for sellers** (sample answer) |
| ![Chat panel with two product cards](docs/screenshots/shop-ai.webp) | ![Chat panel with a table of products running low](docs/screenshots/ask-your-data.webp) |

Every page also has a phone layout:

![Home, product page, checkout, order tracking and the AI chat on a phone](docs/screenshots/phones.webp)

## Built with

| Part | Tools |
| --- | --- |
| Website | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, Radix |
| API | Node.js, Express 5, TypeScript, Zod, Prisma 7 |
| Data | PostgreSQL 18 (Neon), Redis (Upstash) |
| Services | PayMongo (payments), Cloudinary (photos and documents), Brevo (email), Google sign-in, Claude (AI) |
| Tests | Vitest, Supertest, Playwright, axe |
| Hosting | Vercel (website), Render (API), GitHub Actions (tests and deploys) |

## How it fits together

```mermaid
flowchart LR
  Browser --> Vercel["Vercel<br/>website, passes /api on"]
  Vercel --> API["Render<br/>Express API"]
  API --> PG[("PostgreSQL<br/>Neon")]
  API --> Redis[("Redis<br/>Upstash")]
  API --> Pay["PayMongo"]
  Pay -- signed webhook --> API
  API --> Mail["Brevo"]
  API --> AI["Claude"]
  API --> Media["Cloudinary"]
  Browser -. signed upload .-> Media
```

The website and the API share one address, so sign-in cookies stay first-party. The API checks every request itself;
the website only decides what to show.

## Problems worth a look

- **The last item is sold only once.** Placing an order locks the stock rows in a fixed order and takes all of it or
  none, so two shoppers can't buy the same last item.
- **A double click never makes two orders.** Each checkout carries its own key, and sending it again returns the same
  order. Payments are confirmed by PayMongo's signed webhook or when the shopper returns, whichever comes first.
- **The AI can't reach someone else's data.** Claude can only choose from fixed, read-only lookups that our code runs with
  that person's permissions. Product cards and tables are drawn from the database, so a made-up product or price never
  shows up there. Its sentences can still be wrong, and the chat says so.
- **Rate limits count the real visitor.** Requests pass through several proxies, and some of them forward a faked
  address. The right header was found by measuring, and every deploy checks it again.
- **The API and website can't drift apart.** The website's types are generated from the API's OpenAPI file, so a
  changed endpoint breaks the build instead of a page.

## Tests

| What | How many (December 2026) |
| --- | --- |
| API and database tests, on real PostgreSQL in CI | 611 |
| Website unit tests | 366 |
| Browser tests at desktop and phone size, with accessibility checks | 648 |

Every push to `main` runs the tests for the part that changed. A change goes live only if they all pass, and the live
site is checked after each deploy.

## Security

Passwords are hashed with Argon2id and sign-in uses short-lived, rotating passes in httpOnly cookies. Two-step
verification is required for sellers and admins, and sensitive changes ask "Confirm it's you" first. Admin decisions go
into an audit log that nobody can edit. The [full security checklist](backend/README.md#security-checklist-whats-in-place)
explains each item.

## Run it on your computer

You need Node.js 24.7 or newer, and free [Neon](https://neon.tech) (PostgreSQL) and [Upstash](https://upstash.com)
(Redis) databases.

```bash
# 1. The API
cd backend
npm install
cp .env.example .env    # then fill in DATABASE_URL, DIRECT_URL and REDIS_URL
npm run secrets         # creates the secret keys in .env
npm run db:migrate      # creates the tables
npm run db:seed         # adds the sample stores and products
npm run dev             # http://localhost:4000/health

# 2. The website, in a second terminal
cd frontend
npm install
npm run dev             # http://localhost:5173
```

Payments, email, photo uploads, Google sign-in and the AI are optional. Without their keys those features stay off, and
emails are printed in the API's terminal.

### Test payments

Payments run in PayMongo's test mode, so never enter real card details. PayMongo blocks GCash and Maya test payments
above about ₱10,000, but card payments go through even above ₱20,000, so use a card for bigger test orders.

## Known limits

- Payouts to sellers are simulated, and sellers type in the courier's tracking number themselves.
- Returning a delivered item isn't built, although the shop mentions 30-day returns. Orders can be cancelled and
  refunded before they ship.
- The AI assistant is off on the live site, as explained above.

## Read more

- [API guide](backend/README.md): every feature, deployment, testing and security
- [API contract](backend/openapi/openapi.yaml): all 146 operations
- [Database design](backend/docs/database-design.md): the 39 tables, with diagrams and the reasons behind them
- [Website guide](frontend/README.md): structure, design tokens and how each area works
