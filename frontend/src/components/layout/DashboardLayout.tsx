import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useMatches, useNavigate } from "react-router";
import { useDataAssistant } from "@/app/assistantContext";
import { DataAssistantProvider } from "@/assistant/DataAssistant";
import { mayUse, rolesText } from "@/auth/adminRoles";
import { useMe } from "@/auth/session";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/cn";
import { adminSearch, sellerSearchHref, type DashSearch } from "./dashSearch";
import { DashSlotsContext, DashTitleContext } from "./dashSlots";
import { ADMIN_NAV, SELLER_NAV } from "./links";
import { SkipLink } from "./SkipLink";

type Area = "seller" | "admin";

const AREA = {
  seller: { nav: SELLER_NAV, badge: "SELLER", badgeClass: "bg-bg-accent text-text-on-accent", avatar: "accent" },
  admin: { nav: ADMIN_NAV, badge: "ADMIN", badgeClass: "bg-bg-ai text-text-inverse", avatar: "ai" }
} as const;

const SELLER_SEARCH: DashSearch = { placeholder: "Search orders, products…", href: sellerSearchHref };

/** The page's title comes from its route (`handle.title`): the top bar shows it as the page's heading. */
function usePageTitle(): string {
  const matches = useMatches();
  for (let i = matches.length - 1; i >= 0; i--) {
    const h = matches[i]?.handle as { title?: string } | undefined;
    if (h?.title) return h.title;
  }
  return "";
}

/**
 * Figma _dash.js sidebar: 248 px navy, logo + role tag, the menu, "Ask your data", and who's signed in at the bottom
 * (an admin with their roles, "Support · Finance", which also decide what's in their menu).
 */
function Sidebar({ area, onNavigate, onAsk }: { area: Area; onNavigate?: () => void; onAsk: () => void }) {
  const a = AREA[area];
  const me = useMe().data;
  return (
    <div className="flex h-full flex-col gap-1 bg-bg-inverse px-4 py-6">
      <div className="flex items-center gap-2 px-1 pb-5">
        <Logo inverse bare to={area === "seller" ? "/seller" : "/admin"} />
        <span className={cn("rounded-sm px-2 py-0.5 type-label-xs", a.badgeClass)}>{a.badge}</span>
      </div>
      <nav aria-label={area === "seller" ? "Seller Center" : "Admin"} className="flex flex-col gap-1">
        {a.nav.filter((l) => area === "seller" || mayUse(me?.adminRoles, l.role)).map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn("flex h-10 items-center gap-3 rounded-md px-3", isActive ? "bg-bg-inverse-soft type-label-m text-text-inverse" : "type-body-s text-text-inverse-muted hover:bg-bg-inverse-soft/60")
            }
          >
            {({ isActive }) => (
              <>
                <Icon name={l.icon} size={18} className={isActive ? "text-icon-inverse" : "text-icon-secondary"} />
                {l.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <button type="button" onClick={onAsk} className="mt-1 flex items-center gap-3 rounded-md bg-bg-ai px-3 py-2.5 type-label-m text-text-inverse hover:bg-bg-ai/90">
        <Icon name="sparkles" size={18} />
        Ask your data
      </button>
      <span className="flex-1" />
      {me && (
        <Link to="/account" onClick={onNavigate} className="flex items-center gap-2.5 border-t border-border-inverse px-1 pt-4">
          <Avatar name={me.name} size="s" tone={a.avatar} />
          <span className="flex min-w-0 flex-col">
            {/* Screen readers hear "Your account: SoundCraft Audio, Seller"; the visible words stay part of the name. */}
            <span className="sr-only">Your account: </span>
            <span className="truncate type-label-s text-text-inverse">{me.name}</span>
            <span className="type-body-xs text-text-inverse-muted">{area === "seller" ? "Seller" : rolesText(me?.adminRoles)}</span>
          </span>
        </Link>
      )}
    </div>
  );
}

function MobileSidebar({ area }: { area: Area }) {
  const [open, setOpen] = useState(false);
  const data = useDataAssistant();
  const menu = useRef<HTMLButtonElement>(null);
  // "Ask your data" closes the menu first; the chat opens once focus is back on ☰, where closing the chat returns it.
  const asking = useRef(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger ref={menu} aria-label="Menu" className="flex size-10 items-center justify-center rounded-full text-icon-inverse">
        <Icon name="menu" size={24} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="vd-overlay fixed inset-0 z-50 bg-bg-inverse/55" />
        <Dialog.Content
          aria-describedby={undefined}
          className="vd-sheet fixed inset-y-0 left-0 z-50 w-62 max-w-[85vw] overflow-y-auto shadow-xl outline-none"
          onCloseAutoFocus={(e) => {
            if (!asking.current) return;
            asking.current = false;
            e.preventDefault();
            menu.current?.focus();
            data.open();
          }}
        >
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <Sidebar
            area={area}
            onNavigate={() => setOpen(false)}
            onAsk={() => {
              asking.current = true;
              setOpen(false);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Every page of an area, with its "Ask your data" around it: the chat stays while you move between the pages. */
export function DashboardLayout({ area }: { area: Area }) {
  return (
    <DataAssistantProvider area={area}>
      <Shell area={area} />
    </DataAssistantProvider>
  );
}

/**
 * Seller Center and Admin (Figma _dash.js). Desktop: sidebar + a 72 px top bar with the page title and search, the page
 * on light grey with 32 px padding. Phones: a navy top bar whose ☰ opens the same sidebar as a sheet.
 * The search box opens a list with the words (dashSearch.ts: a seller's orders or products; what an admin's roles allow).
 */
function Shell({ area }: { area: Area }) {
  const a = AREA[area];
  const data = useDataAssistant();
  // The route's title, unless the page names itself (useDashTitle: "Order #VD-21458").
  const routeTitle = usePageTitle();
  const [ownTitle, setOwnTitle] = useState<string | null>(null);
  const title = ownTitle ?? routeTitle;
  const me = useMe().data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // An admin's appears once their roles are known, so its words don't change under their eyes.
  const search = area === "seller" ? SELLER_SEARCH : me ? adminSearch(me.adminRoles) : null;
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    if (search) void navigate(search.href(q, pathname));
  };
  // Where pages put their own buttons (PageActions): after the search on desktops, beside the title on phones.
  const [desktopSlot, setDesktopSlot] = useState<HTMLDivElement | null>(null);
  const [phoneSlot, setPhoneSlot] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(() => ({ desktop: desktopSlot, phone: phoneSlot }), [desktopSlot, phoneSlot]);
  return (
    <div className="flex min-h-dvh bg-bg-subtle">
      <SkipLink />
      <title>{`${title} · ${area === "seller" ? "Seller Center" : "Admin"} · Vendora`}</title>
      <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 overflow-y-auto lg:block">
        <Sidebar area={area} onAsk={data.open} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="hidden h-18 items-center gap-3 border-b border-border-default bg-bg-page px-8 lg:flex">
          <h1 className="min-w-0 flex-1 truncate type-heading-h3 text-text-primary">{title}</h1>
          {search && (
            <form role="search" onSubmit={onSearch} key={pathname}>
              <SearchInput name="q" size="s" label={search.placeholder.replace("…", "")} placeholder={search.placeholder} className="w-75" />
            </form>
          )}
          <div ref={setDesktopSlot} className="flex shrink-0 items-center gap-3 empty:hidden" />
        </header>
        <header className="flex h-14 items-center gap-2 bg-bg-inverse px-3 lg:hidden">
          <MobileSidebar area={area} />
          <Logo inverse bare to={area === "seller" ? "/seller" : "/admin"} />
          <span className="flex-1" />
          {me && <Avatar name={me.name} size="s" tone={a.avatar} />}
        </header>
        <main id="main" tabIndex={-1} className="flex flex-1 flex-col gap-4 p-4 outline-none lg:gap-6 lg:p-8">
          <div className="flex items-center gap-3 lg:hidden">
            <h1 className="min-w-0 flex-1 type-heading-h3 text-text-primary">{title}</h1>
            <div ref={setPhoneSlot} className="flex shrink-0 items-center gap-2 empty:hidden" />
          </div>
          <DashSlotsContext.Provider value={slots}>
            <DashTitleContext.Provider value={setOwnTitle}>
              <Outlet />
            </DashTitleContext.Provider>
          </DashSlotsContext.Provider>
        </main>
      </div>
    </div>
  );
}
