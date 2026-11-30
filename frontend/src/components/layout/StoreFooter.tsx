import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { CONTAINER, FOOTER_COLUMNS } from "./links";

// Figma "Footer/Desktop" (1024 px and up) and "Footer/Mobile" (link groups fold into rows that open).

const YEAR = new Date().getFullYear();

/**
 * The newsletter box. The API has no newsletter, so instead of pretending, it says so in the shared Modal
 * (nothing is sent or saved). The email field is still a real, validated field.
 */
function Newsletter({ stacked }: { stacked?: boolean }) {
  const [told, setTold] = useState(false);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTold(true);
  };
  return (
    <>
      <form onSubmit={onSubmit} className={cn("flex gap-3", stacked ? "flex-col" : "items-center")}>
        <label className={cn("flex h-12 items-center rounded-lg bg-bg-inverse-soft px-3.5 inset-ring inset-ring-border-inverse focus-within:inset-ring-2 focus-within:inset-ring-text-inverse-muted", stacked ? "w-full" : "w-80")}>
          <span className="sr-only">Email address for the newsletter</span>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-inverse outline-none placeholder:text-text-inverse-muted"
          />
        </label>
        <Button type="submit" size="l" fullWidth={stacked}>
          Subscribe
        </Button>
      </form>
      <Modal
        open={told}
        onOpenChange={setTold}
        title="The newsletter isn't part of this demo"
        description="Vendora is a portfolio project, so there's no mailing list yet and your email wasn't saved."
      />
    </>
  );
}

function FooterLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="type-body-s text-text-inverse-muted hover:text-text-inverse">
      {children}
    </Link>
  );
}

function DesktopFooter() {
  return (
    <div className={cn(CONTAINER, "hidden flex-col gap-10 pb-8 pt-14 lg:flex")}>
      <div className="flex items-center justify-between gap-8 border-b border-border-inverse pb-10">
        <div className="flex flex-col gap-1.5">
          <h2 className="type-heading-h3 text-text-inverse">Get deals before anyone else</h2>
          <p className="type-body-s text-text-inverse-muted">Weekly picks from top sellers. No spam — unsubscribe anytime.</p>
        </div>
        <Newsletter />
      </div>
      <div className="flex gap-12">
        <div className="flex w-80 shrink-0 flex-col gap-4">
          <Logo inverse className="self-start" />
          <p className="type-body-s text-text-inverse-muted">
            The marketplace for independent sellers. 2M+ products from 12,000 verified stores, with buyer protection on every order.
          </p>
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title} className="flex flex-1 flex-col gap-3">
            <h2 className="type-label-m text-text-inverse">{col.title}</h2>
            <ul className="flex flex-col gap-3">
              {col.links.map((l) => (
                <li key={l.label}>
                  <FooterLink to={l.to}>{l.label}</FooterLink>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-border-inverse pt-6 type-body-xs text-text-inverse-muted">
        <p>© {YEAR} Vendora. All rights reserved.</p>
        <p className="flex items-center gap-1.5">
          <Icon name="lock" size={14} />
          Secure payments powered by PayMongo
        </p>
      </div>
    </div>
  );
}

function MobileFooter() {
  return (
    <div className="flex flex-col gap-6 px-4 pb-6 pt-8 lg:hidden">
      <Logo inverse className="self-start" />
      <div className="flex flex-col gap-2.5">
        <h2 className="type-heading-h4 text-text-inverse">Get deals before anyone else</h2>
        <Newsletter stacked />
      </div>
      <div>
        {FOOTER_COLUMNS.map((col) => (
          // <details> opens and closes with no script and is announced as expandable.
          <details key={col.title} className="group border-b border-border-inverse">
            <summary className="flex h-13 cursor-pointer list-none items-center justify-between type-label-m text-text-inverse [&::-webkit-details-marker]:hidden">
              {col.title}
              <Icon name="chevron-down" size={18} className="text-icon-inverse transition-transform duration-200 ease-vendora group-open:rotate-180" />
            </summary>
            <ul className="flex flex-col gap-3 pb-4">
              {col.links.map((l) => (
                <li key={l.label}>
                  <FooterLink to={l.to}>{l.label}</FooterLink>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <p className="type-body-xs text-text-inverse-muted">© {YEAR} Vendora · Secure payments by PayMongo</p>
    </div>
  );
}

export function StoreFooter() {
  return (
    <footer className="bg-bg-inverse">
      <DesktopFooter />
      <MobileFooter />
    </footer>
  );
}
