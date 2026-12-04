import { ContactLink, LegalPage, List, PageLink, Section } from "./LegalPage";

/** Terms of service: plain-language rules for a portfolio demo (F2a). Update LAST_UPDATED with every edit. */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      intro={
        <>
          These terms are the rules for using Vendora. By creating an account or using the site, you agree to them and to our{" "}
          <PageLink to="/info/privacy">Privacy policy</PageLink>.
        </>
      }
    >
      <Section title="A demo, not a real shop">
        <List>
          <li>Vendora is a portfolio project that shows how an online marketplace works. Products and stores are sample data, and nothing is delivered.</li>
          <li>Payments run in PayMongo's test mode, so no real money moves. Use PayMongo's test cards and never enter real card details.</li>
          <li>Seller fees (5% of each order) and payouts are simulated.</li>
        </List>
      </Section>

      <Section title="Your account">
        <List>
          <li>You must be at least 18, and give your real name and an email address you control.</li>
          <li>Keep your password safe and don't share your account. Two-step verification adds extra protection.</li>
          <li>If you think someone else used your account, change your password and tell us.</li>
        </List>
      </Section>

      <Section title="Using Vendora fairly">
        <p>Please don't:</p>
        <List>
          <li>break the law or anyone's rights, for example by posting photos or text you don't own;</li>
          <li>post anything false, harmful, hateful or illegal in listings, reviews or chats;</li>
          <li>try to get into other people's accounts or data, or get around limits and security checks;</li>
          <li>attack, overload or scan the site, or copy it with automated tools.</li>
        </List>
        <p>
          Found a security problem? Please email <ContactLink /> instead of testing it on other people's accounts.
        </p>
      </Section>

      <Section title="Selling on Vendora">
        <p>
          Sellers apply and are reviewed before their store opens. Listings must be accurate and legal. We may remove listings that break these terms, warn
          sellers, and suspend accounts that keep breaking them.
        </p>
      </Section>

      <Section title="Vendora AI">
        <p>
          Vendora AI writes its answers automatically, and they can be wrong. Check prices, stock and other important details on the product or order page,
          and don't share passwords or payment details in a chat.
        </p>
      </Section>

      <Section title="Availability and changes">
        <p>
          Vendora runs on free hosting: the first visit after a quiet spell can take about 30 seconds, and the site may sometimes be unavailable. We may change
          or remove features and sample data at any time.
        </p>
      </Section>

      <Section title="Responsibility">
        <p>
          Vendora is provided as it is, without guarantees. As far as the law allows, we aren't responsible for losses from using it. Since it's a demo, no real
          purchases or payments happen.
        </p>
      </Section>

      <Section title="Suspending or closing accounts">
        <p>We may suspend or close accounts that break these terms. You can stop using Vendora at any time and delete your account yourself, in Sign-in & security, once your orders and refunds are finished.</p>
      </Section>

      <Section title="Law">
        <p>These terms are governed by the laws of the Philippines.</p>
      </Section>

      <Section title="Changes and contact">
        <p>
          When these terms change, the date at the top changes too. Questions? Email <ContactLink />.
        </p>
      </Section>
    </LegalPage>
  );
}
