import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { Icon } from "@/components/icons/Icon";
import { Button, ButtonLink } from "@/components/ui/Button";
import { DEALS_LINK } from "@/components/layout/links";

const POPULAR = [
  { label: "Today's deals", to: DEALS_LINK.to },
  { label: "Headphones", to: "/search?category=headphones" },
  { label: "Running shoes", to: "/search?q=running%20shoes" },
  { label: "Skincare", to: "/search?category=skincare" }
];

/**
 * Any address the site doesn't have (Figma "Page Not Found"; phones: the same, buttons stacked full width like our phone
 * Modals, drawn in Figma with F3's design script). A search box, the way home, Vendora AI and popular links.
 */
export default function NotFoundPage() {
  return <NotFoundView docTitle="Page not found" heading="We couldn't find that page" message="The link may be broken or the page may have moved." />;
}

/** The same page for something that's gone, e.g. a product that was removed ("We couldn't find that product"). */
export function NotFoundView({ docTitle, heading, message }: { docTitle: string; heading: string; message: string }) {
  const navigate = useNavigate();
  const assistant = useAssistant();
  const [q, setQ] = useState("");
  const search = (e: FormEvent) => {
    e.preventDefault();
    void navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search");
  };
  return (
    <section className="mx-auto flex w-full max-w-160 flex-col items-center gap-4 px-4 py-16 text-center lg:py-40">
      <title>{`${docTitle} · Vendora`}</title>
      <p aria-hidden className="type-display-xl text-text-muted">
        404
      </p>
      <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">{heading}</h1>
      <p className="type-body-m text-text-secondary lg:type-body-l">{message}</p>
      <form role="search" onSubmit={search} className="flex h-12 w-full max-w-120 items-center gap-2.5 rounded-md bg-bg-page px-4 inset-ring inset-ring-border-strong focus-within:inset-ring-2 focus-within:inset-ring-border-focus">
        <Icon name="search" size={20} className="text-icon-secondary" />
        <input type="search" aria-label="Search Vendora" placeholder="Search 2M+ products" value={q} onChange={(e) => setQ(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted" />
      </form>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <ButtonLink to="/" variant="primary" size="l" icon="home">
          Go to homepage
        </ButtonLink>
        <Button variant="ai" size="l" icon="sparkles" onClick={() => assistant.open()}>
          Ask Vendora AI
        </Button>
      </div>
      <nav aria-label="Popular" className="flex flex-wrap items-center justify-center gap-2 pt-4">
        <span className="type-body-s text-text-secondary">Popular:</span>
        {POPULAR.map((p) => (
          <Link key={p.label} to={p.to} className="inline-flex h-9 items-center rounded-full bg-bg-page px-3.5 type-label-m text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle">
            {p.label}
          </Link>
        ))}
      </nav>
    </section>
  );
}
