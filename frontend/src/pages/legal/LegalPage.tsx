import type { ReactNode } from "react";
import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Reveal } from "@/lib/motion";
import { CONTACT_EMAIL, LAST_UPDATED } from "./legalInfo";

/**
 * The privacy policy and terms of service (F2a; Google needs both before it publishes "Continue with Google").
 * Figma "Privacy Policy — Desktop / Mobile": one 720px reading column between the store header and footer.
 */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-180 flex-col gap-6 px-4 pt-6 pb-10 lg:gap-8 lg:px-0 lg:pt-12 lg:pb-20">
      <title>{`${title} · Vendora`}</title>
      <header className="flex flex-col gap-2">
        <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">{title}</h1>
        <p className="type-body-s text-text-secondary">Last updated {LAST_UPDATED}</p>
      </header>
      <Alert title="Vendora is a portfolio project">
        It's a working demo of an online marketplace. Products and stores are sample data, nothing is delivered, and payments run in
        PayMongo's test mode, so no real money moves. Please don't enter real card details.
      </Alert>
      <p className="type-body-m text-text-primary">{intro}</p>
      {children}
    </article>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Reveal as="section" className="flex flex-col gap-3">
      <h2 className="type-heading-h3 text-text-primary">{title}</h2>
      <div className="flex flex-col gap-3 type-body-m text-text-primary">{children}</div>
    </Reveal>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-text-secondary">{children}</ul>;
}

// Links inside text are underlined, so they don't rely on color alone (WCAG 1.4.1).
const linkClass = "text-text-ai underline underline-offset-2 hover:no-underline";

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={linkClass} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export function PageLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={linkClass}>
      {children}
    </Link>
  );
}

export function ContactLink() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
      {CONTACT_EMAIL}
    </a>
  );
}
