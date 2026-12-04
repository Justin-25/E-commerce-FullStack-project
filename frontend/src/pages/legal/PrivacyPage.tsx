import { ContactLink, ExternalLink, LegalPage, List, PageLink, Section } from "./LegalPage";

/**
 * Privacy policy. Every statement matches what the API really does (checked in the code, 2026-12-02): cookies in
 * auth/tokens.ts, csrf.ts and ai.routes.ts; security records in sessions, trusted_devices and security_events;
 * store visits in stores/visits.ts (daily salt, never stored); the password check in lib/breachedPasswords.ts. Update it, and
 * LAST_UPDATED, when a feature changes what's kept.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="This page explains what Vendora keeps about you, why, who else handles it, and what you can do about it. In short: we keep what's needed to run your account and orders, we don't sell your data or show ads, and you can ask for a copy or for deletion at any time."
    >
      <Section title="Who runs Vendora">
        <p>
          Vendora is a portfolio project by its developer, based in the Philippines. For questions or requests about your data, email <ContactLink />.
        </p>
      </Section>

      <Section title="What we keep">
        <List>
          <li>
            Your account: your name and email address. Your password itself is never stored, only an Argon2id hash: a one-way scrambled form
            that can't be turned back into the password.
          </li>
          <li>
            If you use Continue with Google: your Google account's name, email address and account ID. We never get your Google password or
            anything else in your Google account.
          </li>
          <li>
            Security records: when you sign in, from which browser and device, your IP address and, when available, the approximate place it
            points to, and failed sign-in attempts. With two-step verification on, the key for your authenticator app (encrypted) and your backup codes
            (stored only as one-way scrambled forms).
          </li>
          <li>
            Shopping: your delivery addresses with their names and mobile numbers, your cart, wishlist, orders and reviews, the stores you
            follow and the listings you report.
          </li>
          <li>
            Selling: your store's details, your application (including your TIN and ID documents, kept private) and the GCash or bank account
            for your payouts.
          </li>
          <li>
            Vendora AI: the questions you ask and its answers, so you can continue a chat and so the daily limits work.
          </li>
        </List>
      </Section>

      <Section title="How we use it">
        <List>
          <li>
            To create and run your account, sign you in and keep it safe: limits on sign-in attempts, two-step verification, and an email when something
            important changes, such as your password or email address.
          </li>
          <li>To handle orders: payment, delivery updates, cancellations, refunds and seller payouts.</li>
          <li>
            To send the emails you need: sign-up codes, password reset links, order updates and, unless you turn them off, price drops on your wishlist.
          </li>
          <li>
            To show sellers how many people visit their store, without identifying anyone: a visit is counted as a scrambled code made from your IP address and
            browser with a key that changes every day and is never stored.
          </li>
          <li>To review reported listings and keep the marketplace safe.</li>
        </List>
        <p>We don't sell your data, we don't show ads, and we don't use analytics, advertising or tracking cookies.</p>
      </Section>

      <Section title="Who can see it">
        <List>
          <li>Sellers you buy from see what they need to deliver your order: your name, delivery address, mobile number and what you ordered.</li>
          <li>
            Vendora's admins can see account and order details when they help with support, payments or reported listings. What each admin can see depends on
            their role.
          </li>
          <li>We share data with authorities only when the law requires it.</li>
        </List>
        <p>These services handle data for us, only to run Vendora. Some of them store it outside the Philippines.</p>
        <List>
          <li>Vercel and Render host the website and the API, Neon stores the database, and Upstash keeps short-lived data such as sign-in limits.</li>
          <li>PayMongo handles payments, in test mode. You type card details on PayMongo's own page; Vendora never sees them.</li>
          <li>Brevo sends our emails. Cloudinary stores product photos and, privately, sellers' documents.</li>
          <li>Google, only if you choose Continue with Google.</li>
          <li>Anthropic: Vendora AI's answers come from Anthropic's Claude, which receives your question and the product or order details needed to answer it.</li>
          <li>
            Have I Been Pwned: when you choose a password, we check it against known leaked passwords by sending only the first 5 characters of its SHA-1
            hash, never the password itself.
          </li>
        </List>
      </Section>

      <Section title="Cookies">
        <p>Vendora uses only the cookies it needs to work, all set by Vendora itself:</p>
        <List>
          <li>Sign-in cookies keep you signed in: for one day, or 30 days if you choose "Keep me signed in". Scripts on the page can't read them.</li>
          <li>
            Security cookies protect forms against cross-site attacks, remember a device you trust for two-step verification (30 days), and hold a sign-in
            step for a few minutes, for example while Google checks it's you.
          </li>
          <li>A Vendora AI cookie lets you continue a chat without an account.</li>
        </List>
        <p>There are no analytics, advertising or tracking cookies.</p>
      </Section>

      <Section title="How long we keep it">
        <List>
          <li>Your account, shopping and security records: for as long as your account exists.</li>
          <li>Sign-ins end after one day, or 30 days with "Keep me signed in". A trusted device stops being trusted after 30 days.</li>
          <li>Vendora AI chats are deleted 30 days after their last message.</li>
          <li>
            You can delete your account yourself, in Sign-in & security. It happens at once and can't be undone. We delete your name, email address,
            phone number, password, saved addresses, cart, wishlist, followed stores, Vendora AI chats, Google sign-in and sign-in history, and a store
            set-up you never submitted, with its documents. Your orders, payments and reviews stay, without your name or contact details (reviews show
            "Deleted user"), because sellers, refunds, payouts and honest ratings depend on them; each order keeps only its city, province and region.
          </li>
          <li>
            While an order is unpaid, being prepared or on its way, or a refund to you isn't finished, deleting waits until it is. A seller's store is
            closed by Vendora support first.
          </li>
          <li>
            PayMongo, Brevo and Google keep their own records of payments, emails and sign-ins under their own policies; deleting your Vendora account
            doesn't delete those. Our database host keeps a short history for undoing mistakes, so deleted details leave it a little later.
          </li>
        </List>
      </Section>

      <Section title="Your rights">
        <p>
          Under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), you have the right to be informed, to see your data, to have it corrected, to
          object to its use, to have it deleted or blocked, to get a copy you can take elsewhere, and to be compensated for damage. You can change most
          details in your account, and delete it in Sign-in & security. For anything else, email <ContactLink />. You can also complain to the{" "}
          <ExternalLink href="https://privacy.gov.ph">National Privacy Commission</ExternalLink>.
        </p>
      </Section>

      <Section title="Keeping it safe">
        <p>
          Passwords are hashed with Argon2id. Two-step verification is available to everyone and required for sellers and admins. Every page uses HTTPS,
          sign-in cookies can't be read by scripts, sign-in attempts are limited, and sellers' documents are private. No system is perfect: if a breach puts
          your data at risk, we'll tell you and the National Privacy Commission, as the law requires.
        </p>
      </Section>

      <Section title="Google sign-in">
        <p>
          If you use Continue with Google, Vendora receives only your name, email address and Google account ID, and uses them only to sign you in and show
          your name. Vendora's use of information received from Google APIs follows the{" "}
          <ExternalLink href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</ExternalLink>.
        </p>
      </Section>

      <Section title="Children">
        <p>Vendora isn't meant for anyone under 18.</p>
      </Section>

      <Section title="Changes">
        <p>
          When this policy changes, the date at the top changes too, and for important changes we'll also email account holders. See also our{" "}
          <PageLink to="/info/terms">Terms of service</PageLink>.
        </p>
      </Section>
    </LegalPage>
  );
}
