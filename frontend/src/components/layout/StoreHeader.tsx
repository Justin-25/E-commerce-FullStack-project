import * as Dialog from "@radix-ui/react-dialog";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe, type User } from "@/auth/session";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/icons/Icon";
import { IconButton } from "@/components/ui/Button";
import { useCartCount } from "@/cart/useCart";
import { useCategories } from "@/catalog/useCategories";
import { cn } from "@/lib/cn";
import { useAddresses } from "@/pages/account/addresses/addressesApi";
import { CartLink } from "./CartLink";
import { CATEGORY_LINKS, CONTAINER, DEALS_LINK, info } from "./links";

// Figma "Header/Desktop" (1024 px and up) and "Header/Mobile" (phones and tablets, with the bottom tab bar).

const firstName = (u: User) => u.name.trim().split(/\s+/)[0] ?? u.name;

/** "Sell on Vendora" for shoppers; sellers and admins get a shortcut to their own area instead. */
function workLink(me: User | null | undefined) {
  if (me?.role === "SELLER") return { label: "Seller Center", to: "/seller" };
  if (me?.role === "ADMIN") return { label: "Admin", to: "/admin" };
  return { label: "Sell on Vendora", to: "/seller/onboarding" };
}

function useSearchSubmit() {
  const navigate = useNavigate();
  return (q: string, category: string) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    void navigate(`/search${params.size ? `?${params}` : ""}`);
  };
}

/** Where orders go (Figma "Deliver to Manila 1000"): the default address's city and postal code; signed out, or with no address yet, the country. */
function DeliverTo({ compact = false }: { compact?: boolean }) {
  const me = useMe().data;
  const addresses = useAddresses({ enabled: Boolean(me) }).data;
  const home = me ? (addresses?.find((a) => a.isDefault) ?? addresses?.[0]) : undefined;
  const place = home ? `${home.city} ${home.postalCode}` : "Philippines";
  if (compact)
    return (
      <p className="flex h-9 items-center gap-1.5 bg-bg-subtle px-4 type-body-xs text-text-secondary">
        <Icon name="map-pin" size={14} className="text-icon-secondary" />
        Deliver to {place}
      </p>
    );
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Icon name="map-pin" size={20} className="text-icon-primary" />
      <p className="flex flex-col">
        <span className="type-body-xs text-text-muted">Deliver to</span>
        <span className="max-w-32 truncate type-label-s text-text-primary">{place}</span>
      </p>
    </div>
  );
}

function DesktopSearch() {
  const [params] = useSearchParams();
  const categories = useCategories();
  const submit = useSearchSubmit();
  const assistant = useAssistant();
  const [category, setCategory] = useState(params.get("category") ?? "");
  const current = categories.data?.find((c) => c.slug === category);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submit(String(new FormData(e.currentTarget).get("q") ?? ""), category);
  };
  return (
    <form role="search" onSubmit={onSubmit} className="flex h-12 min-w-0 flex-1 overflow-hidden rounded-lg bg-bg-page inset-ring-2 inset-ring-border-focus">
      {/* The "All ▾" part is a real <select> laid over the label, so it works with the keyboard and screen readers. */}
      <label className="relative m-0.5 flex shrink-0 items-center gap-1.5 rounded-l-[10px] bg-bg-muted px-3.5 type-label-s text-text-primary has-focus-visible:outline-2 has-focus-visible:outline-border-focus">
        <span className="max-w-32 truncate">{current?.name ?? "All"}</span>
        <Icon name="chevron-down" size={14} />
        <select
          aria-label="Search in category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="absolute inset-0 cursor-pointer appearance-none opacity-0"
        >
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-2 px-3.5">
        <input
          name="q"
          type="search"
          defaultValue={params.get("q") ?? ""}
          aria-label="Search Vendora"
          placeholder="Search 2M+ products, brands and stores"
          className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted"
        />
        <button type="button" onClick={() => assistant.open()} className="flex shrink-0 items-center gap-1 rounded-full bg-bg-ai-subtle px-2.5 py-1 type-label-s text-text-ai hover:bg-bg-ai-muted">
          <Icon name="sparkles" size={14} />
          Ask AI
        </button>
      </div>
      <button type="submit" aria-label="Search" className="m-0.5 flex w-14 shrink-0 items-center justify-center rounded-r-[10px] bg-bg-accent text-icon-primary hover:bg-bg-accent-hover">
        <Icon name="search" size={20} />
      </button>
    </form>
  );
}

/** "Sign in" from any page comes back to that page afterwards. */
function useSignInLink(): string {
  const { pathname, search } = useLocation();
  return withNext("/sign-in", safeNext(pathname + search));
}

function DesktopHeader() {
  const { search } = useLocation();
  const signInLink = useSignInLink();
  const me = useMe().data;
  const cartCount = useCartCount();
  const assistant = useAssistant();
  const work = workLink(me);
  return (
    <div className="hidden lg:block">
      <div className="bg-bg-inverse text-text-inverse">
        <div className={cn(CONTAINER, "flex h-9 items-center justify-between gap-6 type-body-xs")}>
          <p className="flex items-center gap-2">
            <Icon name="truck" size={14} />
            Free delivery on orders over ₱999 · 30-day free returns
          </p>
          <ul className="flex items-center gap-6">
            <li>
              <Link to={work.to} className="hover:underline">
                {work.label}
              </Link>
            </li>
            <li>
              <Link to="/orders" className="hover:underline">
                Track order
              </Link>
            </li>
            <li>
              <Link to={info("help-center")} className="hover:underline">
                Help center
              </Link>
            </li>
            <li className="flex items-center gap-1.5">
              <Icon name="globe" size={14} />
              <span>
                EN · PHP<span className="sr-only"> (English, Philippine pesos)</span>
              </span>
            </li>
          </ul>
        </div>
      </div>
      <div className={cn(CONTAINER, "flex h-20 items-center gap-6")}>
        <Logo />
        <DeliverTo />
        {/* Keyed by the URL so the box shows the current search after any navigation. */}
        <DesktopSearch key={search} />
        <div className="flex shrink-0 items-center gap-5">
          <Link to={me ? "/account" : signInLink} className="flex items-center gap-2 text-icon-primary">
            <Icon name="user" size={22} />
            <span className="flex flex-col">
              <span className="type-body-xs text-text-muted">{me ? `Hello, ${firstName(me)}` : "Hello, sign in"}</span>
              <span className="type-label-s text-text-primary">Account &amp; orders</span>
            </span>
          </Link>
          <Link to="/wishlist" aria-label="Wishlist" title="Wishlist" className="text-icon-primary">
            <Icon name="heart" size={22} />
          </Link>
          <CartLink count={cartCount} withLabel />
        </div>
      </div>
      <nav aria-label="Shop by category" className="border-y border-border-default">
        <ul className={cn(CONTAINER, "flex h-12 items-center gap-7 overflow-hidden whitespace-nowrap")}>
          <li>
            <Link to="/search" className="flex items-center gap-1.5 type-label-m text-text-primary hover:underline">
              <Icon name="menu" size={18} />
              All categories
            </Link>
          </li>
          <li>
            <Link to={DEALS_LINK.to} className="flex items-center gap-1.5 type-label-m text-text-accent hover:underline">
              <Icon name="zap" size={16} />
              {DEALS_LINK.label}
            </Link>
          </li>
          {CATEGORY_LINKS.map((l) => (
            <li key={l.to}>
              <Link to={l.to} className="type-body-s text-text-primary hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
          <li className="ml-auto">
            <button type="button" onClick={() => assistant.open()} className="flex items-center gap-1.5 type-label-m text-text-ai hover:underline">
              <Icon name="sparkles" size={16} />
              Shop with AI
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

/** Phones and tablets: the ☰ menu. Not in Figma (proposed in F1a): the same links as the desktop header, in a side sheet. */
function MobileMenu() {
  const me = useMe().data;
  const signInLink = useSignInLink();
  const work = workLink(me);
  const [open, setOpen] = useState(false);
  const item = "flex h-11 items-center rounded-md px-3 type-body-s text-text-primary hover:bg-bg-muted";
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="-ml-2 flex size-10 items-center justify-center rounded-full text-icon-primary" aria-label="Menu">
        <Icon name="menu" size={24} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="vd-overlay fixed inset-0 z-50 bg-bg-inverse/55" />
        <Dialog.Content aria-describedby={undefined} className="vd-sheet fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[85vw] flex-col gap-4 overflow-y-auto bg-bg-page p-4 shadow-xl outline-none">
          <div className="flex items-center justify-between">
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <Logo />
            <Dialog.Close className="flex size-10 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted" aria-label="Close menu">
              <Icon name="x" size={20} />
            </Dialog.Close>
          </div>
          <nav aria-label="Shop" className="flex flex-col">
            <p className="px-3 pb-1 type-label-xs text-text-muted">Shop</p>
            <Link to={DEALS_LINK.to} onClick={close} className={cn(item, "gap-2 type-label-m text-text-accent")}>
              <Icon name="zap" size={16} />
              {DEALS_LINK.label}
            </Link>
            {CATEGORY_LINKS.map((l) => (
              <Link key={l.to} to={l.to} onClick={close} className={item}>
                {l.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Your account" className="flex flex-col border-t border-border-default pt-4">
            <Link to={me ? "/account" : signInLink} onClick={close} className={item}>
              {me ? "Account" : "Sign in"}
            </Link>
            <Link to="/orders" onClick={close} className={item}>
              Track order
            </Link>
            <Link to="/wishlist" onClick={close} className={item}>
              Wishlist
            </Link>
            <Link to={work.to} onClick={close} className={item}>
              {work.label}
            </Link>
            <Link to={info("help-center")} onClick={close} className={item}>
              Help center
            </Link>
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MobileHeader() {
  const [params] = useSearchParams();
  const cartCount = useCartCount();
  const submit = useSearchSubmit();
  const assistant = useAssistant();
  return (
    <div className="lg:hidden">
      <div className="flex h-14 items-center gap-3 px-4">
        <MobileMenu />
        <Logo />
        <span className="flex-1" />
        <IconButton icon="sparkles" label="Ask Vendora AI" variant="ai" onClick={() => assistant.open()} />
        <CartLink count={cartCount} />
      </div>
      <form
        key={params.toString()}
        role="search"
        className="px-4 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(String(new FormData(e.currentTarget).get("q") ?? ""), params.get("category") ?? "");
        }}
      >
        <div className="flex h-11 items-center gap-2 rounded-lg bg-bg-muted px-3 has-focus-visible:outline-2 has-focus-visible:outline-border-focus">
          <Icon name="search" size={18} className="text-icon-secondary" />
          <input
            name="q"
            type="search"
            defaultValue={params.get("q") ?? ""}
            aria-label="Search Vendora"
            placeholder="Search Vendora"
            className="h-full min-w-0 flex-1 bg-transparent type-body-m text-text-primary outline-none placeholder:text-text-muted"
          />
        </div>
      </form>
      <DeliverTo compact />
    </div>
  );
}

export function StoreHeader() {
  return (
    <header className="bg-bg-page">
      <DesktopHeader />
      <MobileHeader />
    </header>
  );
}
