/**
 * Creates the PayMongo webhook for the deployed API (milestone 9a), once:
 *
 *   npm run paymongo:webhook -- https://vendora-api.onrender.com
 *
 * It uses PAYMONGO_SECRET_KEY from backend/.env (the test-mode key: no real money) and creates a webhook that sends
 * "checkout_session.payment.paid" to <your API>/api/v1/webhooks/paymongo. PayMongo shows the webhook's signing
 * secret (whsk_…) only once: this prints it once, to paste into Render as PAYMONGO_WEBHOOK_SECRET. Run it in your
 * own terminal, and don't paste the secret anywhere else (not in a chat, an issue or a commit).
 */
import { existsSync } from "node:fs";
import { PayMongoGateway } from "../src/lib/paymongo.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.PAYMONGO_SECRET_KEY;
const base = process.argv[2]?.replace(/\/+$/, "");
const EVENTS = ["checkout_session.payment.paid"];

if (!key || !/^sk_(test|live)_/.test(key)) {
  console.error("Set PAYMONGO_SECRET_KEY in backend/.env first (the sk_test_… key from the PayMongo dashboard).");
  process.exit(1);
}
if (!base || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) {
  console.error("Give the API's https address, e.g. npm run paymongo:webhook -- https://vendora-api.onrender.com");
  process.exit(1);
}
const url = `${base}/api/v1/webhooks/paymongo`;
const paymongo = new PayMongoGateway(key);
const existing = (await paymongo.listWebhooks()).find((w) => w.url === url);
if (existing) {
  console.error(`A webhook for ${url} already exists (${existing.id}, ${existing.status}). PayMongo shows a secret only when it creates one: to get a new secret, disable or delete that webhook in the PayMongo dashboard, then run this again.`);
  process.exit(1);
}
const hook = await paymongo.createWebhook(url, EVENTS);
console.log(`Created webhook ${hook.id} (${hook.livemode ? "LIVE mode" : "test mode"}) → ${hook.url}, events: ${hook.events.join(", ")}`);
console.log("");
console.log("Paste this into Render (vendora-api → Environment → PAYMONGO_WEBHOOK_SECRET), then save. It's shown only now:");
console.log(hook.secret);
