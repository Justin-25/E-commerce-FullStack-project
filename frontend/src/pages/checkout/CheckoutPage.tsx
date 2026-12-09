import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useMe } from "@/auth/session";
import { useSignOut } from "@/auth/useSignOut";
import { useGuestCart } from "@/cart/guestCart";
import { MergeNoticeAlert } from "@/cart/MergeNoticeAlert";
import { cartKey } from "@/cart/useCart";
import { Icon } from "@/components/icons/Icon";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { addressesKey, useAddresses } from "@/pages/account/addresses/addressesApi";
import { linkClass } from "@/pages/auth/linkStyle";
import { goPay, paymentPath, useCheckoutSummary, usePlaceOrder, useReloadWhenRestored, type CheckoutSummary, type Choices, type DeliveryOption, type PaymentMethod } from "./checkoutApi";
import {
  AddressCard,
  AddressPicker,
  BuyerProtection,
  CARD,
  NEW_ADDRESS,
  PackageChoice,
  PackageLine,
  PaymentMethods,
  Section,
  SecureNote,
  Steps,
  SummaryLine,
  Sums,
  Terms,
  TextAction,
  type Package
} from "./CheckoutParts";
import { chosenMethod, packagesNote, payLabel, placeProblem, type PlaceProblem } from "./checkoutState";

/** Phones: Figma's sticky "Total · Pay with GCash" bar at the bottom (checkout has no tab bar). */
const PAY_BAR =
  "sticky bottom-0 z-10 -mx-4 -mb-8 flex flex-col gap-2 border-t border-border-default bg-bg-page px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-lg md:-mx-6 md:px-6";

/**
 * /checkout (Figma "Checkout — Desktop / Mobile"): contact, delivery address, Standard or Express per store, payment
 * method, and the summary with the pay button. Every choice asks the API again (POST /checkout/summary saves nothing),
 * so every peso shown is the server's. "Place order" sends the total the shopper saw: if prices moved meanwhile, the
 * API refuses and the new total shows instead of charging something else.
 */
export default function CheckoutPage() {
  const desktop = useMediaQuery(DESKTOP);
  const location = useLocation();
  // Back from "Add a new address": that address is the one used.
  const added = (location.state as { addressId?: unknown } | null)?.addressId;
  const [choices, setChoices] = useState<Choices>(() => ({ delivery: {}, ...(typeof added === "string" ? { addressId: added } : {}) }));
  // Just signed in with things in the browser's cart: they're being added to the account's cart (CartSync). Wait,
  // or checkout would show the cart without them.
  const joining = useGuestCart().length > 0;
  const summary = useCheckoutSummary(choices, !joining);
  useReloadWhenRestored();

  const data = summary.data;
  return (
    <div className={cn(CONTAINER, "flex flex-col gap-4 pb-8 pt-4 lg:gap-6 lg:pb-20 lg:pt-8")}>
      <title>Checkout · Vendora</title>
      <div className="flex items-center justify-center lg:justify-between">
        <h1 className="sr-only type-heading-h1 text-text-primary lg:not-sr-only">Checkout</h1>
        <Steps />
      </div>
      <MergeNoticeAlert />
      {data ? (
        data.blockers.includes("cart_empty") ? (
          <NothingToCheckOut />
        ) : data.blockers.includes("cart_issues") ? (
          <Alert
            tone="warning"
            title="Something in your cart needs attention"
            action={
              <ButtonLink to="/cart" variant="outline" size="s">
                Back to cart
              </ButtonLink>
            }
          >
            An item sold out, has fewer left, or is no longer sold. Fix it in your cart, then check out.
          </Alert>
        ) : (
          <CheckoutForm data={data} choices={choices} setChoices={setChoices} desktop={desktop} refreshing={summary.isFetching} />
        )
      ) : summary.isError ? (
        <Alert
          tone="danger"
          title="We couldn't load checkout"
          action={
            <Button variant="outline" size="s" onClick={() => void summary.refetch()}>
              Try again
            </Button>
          }
        >
          {summary.error.message}
        </Alert>
      ) : (
        <CheckoutLoading />
      )}
    </div>
  );
}

function CheckoutForm({ data, choices, setChoices, desktop, refreshing }: { data: CheckoutSummary; choices: Choices; setChoices: Dispatch<SetStateAction<Choices>>; desktop: boolean; refreshing: boolean }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const place = usePlaceOrder();
  const [picked, setPicked] = useState<PaymentMethod | null>(null);
  const [problem, setProblem] = useState<PlaceProblem | null>(null);
  const [leaving, setLeaving] = useState(false);

  const method = chosenMethod(picked, data.paymentMethods);
  const total = data.totals.totalCentavos ?? 0;
  const itemCount = data.packages.reduce((n, p) => n + p.items.reduce((m, i) => m + i.quantity, 0), 0);
  const ready = data.canPlaceOrder && data.address !== null && method !== null && !refreshing;
  const busy = place.isPending || leaving;
  const hint = !data.address ? "Add a delivery address to place your order." : !method ? "No payment method is available for this order right now." : null;

  const choose = (store: string, option: DeliveryOption) => {
    setProblem(null);
    setChoices((c) => ({ ...c, delivery: { ...c.delivery, [store]: option } }));
  };

  const onPlace = () => {
    if (!ready || busy || !data.address || !method) return;
    setProblem(null);
    place.mutate(
      {
        addressId: data.address.id,
        // Exactly what's on screen: the API refuses if any of it changed.
        delivery: Object.fromEntries(data.packages.map((p) => [p.store.slug ?? "", p.delivery.option ?? "STANDARD"])),
        paymentMethod: method,
        expectedTotalCentavos: total
      },
      {
        onSuccess: ({ order, nextAction }) => {
          if (nextAction?.url) {
            setLeaving(true);
            goPay(nextAction.url, paymentPath(order.id));
          } else void navigate(paymentPath(order.id), { replace: true }); // cash on delivery: the confirmation
        },
        onError: (err) => {
          const p = placeProblem(err);
          setProblem(p);
          const store = p.standardFor;
          if (store) setChoices((c) => ({ ...c, delivery: { ...c.delivery, [store]: "STANDARD" } }));
          if (p.addressGone) {
            setChoices((c) => ({ delivery: c.delivery }));
            void client.invalidateQueries({ queryKey: addressesKey });
          }
          if (p.toCart) void client.invalidateQueries({ queryKey: cartKey });
          if (p.refresh) void client.invalidateQueries({ queryKey: ["checkout-summary"] });
        }
      }
    );
  };

  const feedback = <Feedback problem={problem} hint={hint} />;
  const lines = (
    <>
      {data.packages.flatMap((p) => p.items.map((item) => <SummaryLine key={item.variantId} item={item} store={p.store.name ?? ""} />))}
    </>
  );
  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-3 lg:gap-5">
        <ContactSection desktop={desktop} />
        <AddressSection address={data.address} onPick={(addressId) => setChoices((c) => ({ ...c, addressId }))} />
        <DeliverySection packages={data.packages} chosen={choices.delivery} onChoose={choose} desktop={desktop} />
        <Section n={4} title="Payment method">
          <PaymentMethods
            offered={data.paymentMethods}
            value={method}
            onChange={(m) => {
              setProblem(null);
              setPicked(m);
            }}
          />
          <SecureNote />
        </Section>
      </div>

      {desktop ? (
        <div className="flex flex-col gap-4 lg:sticky lg:top-6">
          <section aria-labelledby="summary-title" className="flex flex-col gap-4 rounded-xl bg-bg-page p-6 shadow-md inset-ring inset-ring-border-default">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="summary-title" className="type-heading-h4 text-text-primary">
                Order summary
              </h2>
              <Link to="/cart" className={linkClass}>
                Edit cart
              </Link>
            </div>
            <ul className="flex flex-col gap-4 pt-1.5">{lines}</ul>
            <hr className="border-border-default" />
            <Sums itemCount={itemCount} packageCount={data.packages.length} subtotal={data.totals.subtotalCentavos ?? 0} delivery={data.totals.deliveryCentavos ?? 0} />
            <hr className="border-border-default" />
            <p className="flex items-center justify-between gap-4">
              <span className="type-heading-h4 text-text-primary">Total</span>
              <span className="type-price-l text-text-primary">{peso(total)}</span>
            </p>
            <Button size="l" icon="lock" fullWidth busy={busy} disabled={!ready} onClick={onPlace}>
              {payLabel(method, total, true)}
            </Button>
            {feedback}
            <Terms />
          </section>
          <BuyerProtection />
        </div>
      ) : (
        <>
          <PhoneSummary itemCount={itemCount} data={data}>
            {lines}
          </PhoneSummary>
          <div className={PAY_BAR}>
            {feedback}
            <div className="flex items-center gap-3">
              <p className="flex shrink-0 flex-col">
                <span className="type-body-xs text-text-secondary">Total</span>
                <span className="type-price-l text-text-primary">{peso(total)}</span>
              </p>
              {/* flex-1, not full width: next to the total, 100% would push the bar past the screen. */}
              <Button size="l" icon="lock" className="min-w-0 flex-1" busy={busy} disabled={!ready} onClick={onPlace}>
                {payLabel(method, total, false)}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** A refused order (next to the button, in the API's words), or why the button is off. */
function Feedback({ problem, hint }: { problem: PlaceProblem | null; hint: string | null }) {
  if (problem)
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="flex gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} className="mt-0.5 shrink-0" />
          {problem.message}
        </p>
        {problem.toCart && (
          <ButtonLink to="/cart" variant="outline" size="s">
            Back to cart
          </ButtonLink>
        )}
      </div>
    );
  return hint ? <p className="type-body-xs text-text-secondary">{hint}</p> : null;
}

/** 1 · Contact (Figma: done ✓): who's ordering; receipts go to this email. "Sign out" like the account menu. */
function ContactSection({ desktop }: { desktop: boolean }) {
  const me = useMe().data;
  const signOut = useSignOut();
  return (
    <Section
      n={1}
      title="Contact"
      done
      action={
        <TextAction onClick={() => signOut.mutate()} disabled={signOut.isPending} aria-busy={signOut.isPending || undefined}>
          Sign out
        </TextAction>
      }
    >
      <p className="flex items-center gap-2.5 type-body-s text-text-secondary">
        {desktop && <Icon name="user" size={18} className="shrink-0 text-icon-secondary" />}
        <span className="min-w-0 break-words">
          {me?.name} · {me?.email}
          {desktop && " · Receipts and updates go here"}
        </span>
      </p>
      <Modal
        open={signOut.isError}
        onOpenChange={() => signOut.reset()}
        tone="danger"
        title="You're still signed in"
        description="We couldn't reach Vendora to sign you out. Check your connection and try again."
      />
    </Section>
  );
}

/** 2 · Delivery address: the one used, "Change" to pick another (the shared Modal), or a first one to add. */
function AddressSection({ address, onPick }: { address: CheckoutSummary["address"]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const saved = useAddresses({ enabled: address !== null });
  return (
    <Section
      n={2}
      title="Delivery address"
      action={
        address && (
          <TextAction aria-haspopup="dialog" onClick={() => setOpen(true)}>
            Change
          </TextAction>
        )
      }
    >
      {address ? (
        <>
          <AddressCard address={address} />
          <AddressPicker open={open} onOpenChange={setOpen} addresses={saved.data ?? [address]} current={address.id} onPick={onPick} />
        </>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="type-body-s text-text-secondary">Where should we deliver? Riders deliver to this address and call its mobile number.</p>
          <ButtonLink to={NEW_ADDRESS} variant="outline" icon="plus">
            Add a delivery address
          </ButtonLink>
        </div>
      )}
    </Section>
  );
}

/**
 * 3 · Delivery: each store ships its own package, Standard or Express. Desktops show the choices (Figma); phones a
 * line per store with "Change" to open them (Figma's phone draws only the lines).
 */
function DeliverySection({ packages, chosen, onChoose, desktop }: { packages: Package[]; chosen: Choices["delivery"]; onChoose: (store: string, option: DeliveryOption) => void; desktop: boolean }) {
  const [editing, setEditing] = useState(false);
  const id = useId();
  const open = desktop || editing;
  return (
    <Section
      n={3}
      title={desktop ? "Delivery options" : "Delivery"}
      action={
        !desktop && (
          <TextAction aria-expanded={editing} aria-controls={id} onClick={() => setEditing((e) => !e)}>
            {editing ? "Done" : "Change"}
          </TextAction>
        )
      }
    >
      {open ? (
        <div id={id} className="flex flex-col gap-3">
          <p className="type-body-s text-text-secondary">{packagesNote(packages.length)}</p>
          {packages.map((p) => (
            <PackageChoice key={p.store.slug} pkg={p} chosen={chosen[p.store.slug ?? ""]} onChoose={(option) => onChoose(p.store.slug ?? "", option)} />
          ))}
        </div>
      ) : (
        <ul id={id} aria-label="Delivery per store" className="flex flex-col gap-3">
          {packages.map((p) => (
            <PackageLine key={p.store.slug} pkg={p} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Phones (Figma): "Order summary · 5 items ⌄" opens the items; the sums always show. */
function PhoneSummary({ itemCount, data, children }: { itemCount: number; data: CheckoutSummary; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className={cn(CARD, "flex flex-col gap-2.5")}>
      <h2 id={`${id}-title`}>
        <button type="button" aria-expanded={open} aria-controls={`${id}-items`} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 rounded-sm text-left type-label-m text-text-primary">
          <span className="flex-1">
            Order summary · {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
          <Icon name="chevron-down" size={18} className={cn("text-icon-primary transition-transform duration-200 ease-out", open && "rotate-180")} />
        </button>
      </h2>
      <ul id={`${id}-items`} hidden={!open} className="flex flex-col gap-4 py-2">
        {children}
      </ul>
      <Sums itemCount={itemCount} packageCount={data.packages.length} subtotal={data.totals.subtotalCentavos ?? 0} delivery={data.totals.deliveryCentavos ?? 0} withItemCount={false} />
    </section>
  );
}

/** Nothing to pay for (e.g. back here after paying): what next. */
function NothingToCheckOut() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-10 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-bg-page">
        <Icon name="cart" size={36} className="text-icon-secondary" />
      </span>
      <h2 className="type-heading-h3 text-text-primary">Your cart is empty</h2>
      <p className="type-body-m text-text-secondary">There's nothing to check out. If you just paid, your order is in Your orders.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink to="/" size="l">
          Start shopping
        </ButtonLink>
        <ButtonLink to="/orders" variant="outline" size="l">
          Your orders
        </ButtonLink>
      </div>
    </div>
  );
}

function CheckoutLoading() {
  return (
    <div aria-busy="true" className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
      <p role="status" className="sr-only">
        Loading checkout…
      </p>
      <div className="flex flex-col gap-3 lg:gap-5">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
      <Skeleton className="h-96 rounded-xl max-lg:hidden" />
    </div>
  );
}
