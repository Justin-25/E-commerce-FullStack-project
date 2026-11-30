import { useState, type ReactNode } from "react";
import tokens from "../../../design/tokens.json";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/icons/Icon";
import { ICON_PATHS, type IconName } from "@/components/icons/iconPaths";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Chip } from "@/components/ui/Chip";
import { DividerLabel } from "@/components/ui/DividerLabel";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { RadioCards } from "@/components/ui/RadioCards";
import { Rating } from "@/components/ui/Rating";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { Toggle } from "@/components/ui/Toggle";
import { Reveal } from "@/lib/motion";

// /dev/ui: every base component next to its Figma name, to compare with the design system page in Figma.
// Only in `npm run dev` and test builds (see router.tsx).

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function Section({ id, title, figma, children }: { id: string; title: string; figma: string; children: ReactNode }) {
  return (
    <Reveal>
      <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-4 rounded-xl bg-bg-page p-6 inset-ring inset-ring-border-default">
        <header className="flex items-baseline justify-between gap-4">
          <h2 id={`${id}-title`} className="type-heading-h4">
            {title}
          </h2>
          <span className="type-body-xs text-text-muted">Figma: {figma}</span>
        </header>
        {children}
      </section>
    </Reveal>
  );
}

const Row = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3">{children}</div>;

const SECTIONS = [
  ["colors", "Colors"],
  ["type", "Text styles"],
  ["buttons", "Buttons"],
  ["badges", "Badges & chips"],
  ["forms", "Form controls"],
  ["feedback", "Alerts & Modal"],
  ["display", "Display"],
  ["icons", "Icons"]
] as const;

export default function UiKit() {
  const [modal, setModal] = useState<null | "default" | "danger" | "success">(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(true);
  const [on, setOn] = useState(true);
  const [qty, setQty] = useState(1);
  const [pay, setPay] = useState<"gcash" | "card" | "cod" | null>("gcash");
  const [chip, setChip] = useState("All");
  const confirmDelete = () => {
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setModal("success");
    }, 800);
  };

  return (
    <div className="min-h-dvh bg-bg-subtle">
      <title>UI kit · Vendora</title>
      <meta name="robots" content="noindex" />
      <header className="sticky top-0 z-10 border-b border-border-default bg-bg-page/95">
        <div className="mx-auto flex max-w-[1248px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-6">
          <Logo />
          <h1 className="type-heading-h4">UI kit</h1>
          <nav aria-label="Sections" className="flex flex-wrap gap-x-4 gap-y-1 type-body-s">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="text-text-secondary hover:text-text-primary">
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main id="main" className="mx-auto flex max-w-[1248px] flex-col gap-6 px-4 py-8 md:px-6">
        <Section id="colors" title="Colors" figma="Variables › Color (semantic)">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {Object.keys(tokens.colors).map((name) => (
              <li key={name} className="flex flex-col gap-1.5">
                <span className="h-12 rounded-md inset-ring inset-ring-border-default" style={{ background: `var(--color-${slug(name)})` }} />
                <span className="type-label-xs">{name}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="type" title="Text styles" figma="Text styles (19)">
          <ul className="flex flex-col gap-3">
            {Object.entries(tokens.text).map(([name, s]) => (
              <li key={name} className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
                <span className="w-28 shrink-0 type-body-xs text-text-muted">
                  {name} · {s.size}/{s.lineHeight}
                </span>
                <span className={`type-${slug(name)}`}>{name.startsWith("Price") ? "₱7,499" : "Great finds from sellers you trust"}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="buttons" title="Buttons" figma="Button · IconButton">
          {(["l", "m", "s"] as const).map((size) => (
            <Row key={size}>
              <Button size={size} icon="cart">
                Add to cart
              </Button>
              <Button size={size} variant="secondary">
                Secondary
              </Button>
              <Button size={size} variant="outline">
                Outline
              </Button>
              <Button size={size} variant="ghost">
                Ghost
              </Button>
              <Button size={size} variant="ai" icon="sparkles">
                Ask AI
              </Button>
              <Button size={size} variant="danger" icon="trash">
                Delete
              </Button>
            </Row>
          ))}
          <Row>
            <Button disabled>Disabled</Button>
            <Button busy>Saving</Button>
            <ButtonLink to="/" variant="outline" trailingIcon="arrow-right">
              A link styled as a button
            </ButtonLink>
          </Row>
          <Row>
            <IconButton icon="heart" label="Save to wishlist" variant="ghost" />
            <IconButton icon="heart" label="Save to wishlist (outline)" variant="outline" />
            <IconButton icon="share" label="Share" variant="subtle" />
            <IconButton icon="x" label="Close" variant="inverse" />
            <IconButton icon="sparkles" label="Ask Vendora AI" variant="ai" />
            <IconButton icon="heart" label="Save to wishlist (small)" variant="outline" size="s" />
          </Row>
        </Section>

        <Section id="badges" title="Badges & chips" figma="Badge · Chip">
          <Row>
            <Badge variant="deal">-25%</Badge>
            <Badge variant="new">New</Badge>
            <Badge variant="bestseller">#1 Best seller</Badge>
            <Badge variant="ai">AI pick</Badge>
            <Badge variant="success">Delivered</Badge>
            <Badge variant="neutral">To ship</Badge>
            <Badge variant="warning">Low stock</Badge>
            <Badge variant="danger">Suspended</Badge>
          </Row>
          <Row>
            {["All", "Deals", "Electronics", "Fashion"].map((c) => (
              <Chip key={c} selected={chip === c} onClick={() => setChip(c)} icon={c === "Deals" ? "zap" : undefined}>
                {c}
              </Chip>
            ))}
            <Chip ai icon="sparkles">
              Compare with last week
            </Chip>
          </Row>
        </Section>

        <Section id="forms" title="Form controls" figma="FormField · Input · Checkbox · Toggle · RadioCard · QuantityStepper · Tabs">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-4">
              <FormField label="Email" type="email" leadingIcon="mail" placeholder="you@example.com" helper="We'll send your receipts here" />
              <FormField
                label="Password"
                type="password"
                leadingIcon="lock"
                defaultValue="hunter2hunter2"
                action={
                  <a href="#forms" className="type-label-s text-text-ai">
                    Forgot password?
                  </a>
                }
                trailing={<IconButton icon="eye-off" label="Show password" size="s" />}
              />
              <FormField label="Full name" defaultValue="M" error="Enter your full name (at least 2 letters)." />
              <FormField label="Store name" defaultValue="SoundCraft Audio" disabled helper="Store names can't be changed after approval." />
              <SearchInput label="Search orders" placeholder="Search orders, products…" />
            </div>
            <div className="flex flex-col gap-5">
              <Checkbox label="Remember this device" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              <Checkbox label="Warn me when stock is low" description="We'll email you when a product drops below 5." />
              <div className="flex items-center gap-3">
                <Toggle checked={on} onCheckedChange={setOn} label="Order updates by email" />
                <span className="type-body-s">Order updates by email ({on ? "on" : "off"})</span>
              </div>
              <QuantityStepper value={qty} onChange={setQty} max={5} label="Quantity of AuraSound Pro" />
              <RadioCards
                legend="Payment method"
                value={pay}
                onChange={setPay}
                options={[
                  { value: "gcash", title: "GCash", description: "Approve the payment in your GCash app", meta: "Free", icon: "wallet" },
                  { value: "card", title: "Credit or debit card", description: "Visa, Mastercard", icon: "credit-card" },
                  { value: "cod", title: "Cash on delivery", description: "Not available for orders over ₱20,000", icon: "banknote", disabled: true }
                ]}
              />
            </div>
          </div>
          <Tabs defaultValue="ship">
            <TabsList aria-label="Order status">
              <TabsTrigger value="ship">To ship (12)</TabsTrigger>
              <TabsTrigger value="shipped">Shipped (31)</TabsTrigger>
              <TabsTrigger value="delivered">Delivered (204)</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
            {["ship", "shipped", "delivered", "all"].map((v) => (
              <TabsContent key={v} value={v} className="pt-4 type-body-s text-text-secondary">
                The “{v}” list goes here.
              </TabsContent>
            ))}
          </Tabs>
        </Section>

        <Section id="feedback" title="Alerts & Modal" figma="Alert · Modal">
          <div className="grid gap-3 md:grid-cols-2">
            <Alert tone="info" title="Delivery estimates">
              Most orders arrive in 2–4 days in Metro Manila.
            </Alert>
            <Alert tone="success" title="Payment received">
              We've told the seller to ship your order.
            </Alert>
            <Alert tone="warning" title="Running low">
              Only 3 left at this price.
            </Alert>
            <Alert tone="danger" title="Payment failed">
              GCash declined the payment. Nothing was charged.
            </Alert>
            <Alert tone="ai" title="Vendora AI">
              3 products will sell out within 7 days at this week's pace.
            </Alert>
          </div>
          <Row>
            <Button variant="outline" onClick={() => setModal("default")}>
              Open “Confirm it's you”
            </Button>
            <Button variant="danger" onClick={() => setModal("danger")}>
              Open a delete confirmation
            </Button>
          </Row>
          <Modal
            open={modal === "default"}
            onOpenChange={(o) => !o && setModal(null)}
            icon="lock"
            title="Confirm it's you"
            description="For your security, enter your password again to continue."
            formId="kit-reauth"
            confirmLabel="Confirm"
          >
            <form
              id="kit-reauth"
              onSubmit={(e) => {
                e.preventDefault();
                setModal(null);
              }}
            >
              <FormField label="Password" type="password" leadingIcon="lock" required autoFocus />
            </form>
          </Modal>
          <Modal
            open={modal === "danger"}
            onOpenChange={(o) => !o && setModal(null)}
            tone="danger"
            title="Delete this address?"
            description="Home · 12 Mabini St, Malate, Manila 1004. This can't be undone."
            confirmLabel="Delete"
            onConfirm={confirmDelete}
            busy={busy}
          />
          <Modal open={modal === "success"} onOpenChange={(o) => !o && setModal(null)} tone="success" title="Address deleted" description="It's no longer in your address book." />
        </Section>

        <Section id="display" title="Display" figma="Logo · Avatar · Rating · DividerLabel · Skeleton">
          <Row>
            <Logo />
            <Logo inverse />
          </Row>
          <Row>
            <Avatar name="Maria Santos" size="s" />
            <Avatar name="Maria Santos" />
            <Avatar name="Maria Santos" size="l" />
            <Avatar name="SoundCraft Audio" size="s" tone="accent" />
            <Avatar name="Ops Admin" size="s" tone="ai" />
          </Row>
          <Row>
            <Rating value={4.7} count={2341} />
            <Rating value={3.2} count={18} />
            <Rating value={5} />
          </Row>
          <DividerLabel>or</DividerLabel>
          <div className="flex items-center gap-3" aria-busy="true">
            <span className="sr-only">Loading…</span>
            <Skeleton className="size-14 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          </div>
        </Section>

        <Section id="icons" title="Icons" figma="Icons (57)">
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-10">
            {(Object.keys(ICON_PATHS) as IconName[]).map((name) => (
              <li key={name} className="flex flex-col items-center gap-1.5 rounded-md p-2 text-icon-primary">
                <Icon name={name} size={24} className={name === "star-filled" ? "text-icon-rating" : undefined} />
                <span className="type-body-xs text-text-secondary">{name}</span>
              </li>
            ))}
          </ul>
        </Section>
      </main>
    </div>
  );
}
