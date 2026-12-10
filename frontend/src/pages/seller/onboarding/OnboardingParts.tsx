import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { STEPS, stepDone, stepNumber, type Onboarding, type StepId } from "./onboardingState";

/** Figma "Seller Onboarding": the page is 1,200 wide inside, 40 from the top bar and 80 from the bottom. */
export const PAGE = "mx-auto w-full max-w-[1248px] px-4 pt-5 pb-16 md:px-6 lg:pt-10 lg:pb-20";
/** Figma's cards: white, 1 px border, radius 16. */
export const CARD = "rounded-xl border border-border-default bg-bg-page";

/**
 * Figma "Steps" (260 wide, from 1024 px): "Open your store", then each step with a green tick when done, a navy
 * number when it's the one open, a grey number otherwise. A step is a link once it can be opened (all but the first
 * need the store saved first).
 */
export function StepsPanel({ o, current }: { o: Onboarding; current: StepId }) {
  return (
    <nav aria-label="Steps to open your store" className="hidden flex-col gap-1 lg:flex">
      <p className="type-heading-h3 text-text-primary">Open your store</p>
      <p className="mb-3 type-body-s text-text-secondary">About 10 minutes</p>
      <ol className="flex flex-col gap-1">
        {STEPS.map((s, i) => {
          const done = stepDone(s.id, o);
          const active = s.id === current;
          const reachable = s.id === "details" || o.store !== null;
          const look = (
            <>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full type-label-s",
                  done ? "bg-bg-success text-icon-inverse" : active ? "bg-bg-inverse text-text-inverse" : "bg-bg-muted text-text-secondary"
                )}
              >
                {done ? <Icon name="check" size={16} /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("type-label-m", active || done ? "text-text-primary" : "text-text-secondary")}>
                  {s.title}
                  {done && <span className="sr-only"> (done)</span>}
                </span>
                <span className="type-body-xs text-text-muted">{s.sub}</span>
              </span>
            </>
          );
          const row = cn("flex items-center gap-3 rounded-lg p-3", active && "bg-bg-page inset-ring inset-ring-border-default");
          return (
            <li key={s.id}>
              {reachable && !active ? (
                <Link to={`?step=${s.id}`} className={cn(row, "transition-colors duration-200 ease-out hover:bg-bg-page")}>
                  {look}
                </Link>
              ) : (
                <div className={row} aria-current={active ? "step" : undefined}>
                  {look}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Phones and tablets: the steps as a short bar (the card's badge says "Step 2 of 4"). */
export function PhoneProgress({ o, current }: { o: Onboarding; current: StepId }) {
  return (
    <div className="mb-4 flex flex-col gap-2 lg:hidden">
      <p className="type-heading-h4 text-text-primary">Open your store</p>
      <div aria-hidden className="flex gap-1.5">
        {STEPS.map((s) => (
          <span key={s.id} className={cn("h-1.5 flex-1 rounded-full", stepDone(s.id, o) ? "bg-bg-success" : s.id === current ? "bg-bg-inverse" : "bg-bg-muted")} />
        ))}
      </div>
    </div>
  );
}

/**
 * Figma "WhySell" (navy, 300 wide). The AI line ("Vendora AI answers buyer questions 24/7") waits for F5 (decided
 * 2026-12-10); the others are true today: no commission in a store's first 30 days (backend lib/fees.ts), automatic
 * payouts every Monday, and buyer protection on every order.
 */
const WHY: [IconName, string][] = [
  ["tag", "0% commission for your first 30 days"],
  ["wallet", "Weekly payouts to your bank or GCash"],
  ["grid", "Simple tools for products, orders and payouts"],
  ["shield-check", "Buyer protection builds trust in new stores"]
];
export function WhySell({ className }: { className?: string }) {
  const id = useId(); // the page has two (one shows at a time): each its own id
  return (
    <aside aria-labelledby={id} className={cn("flex flex-col gap-3.5 rounded-xl bg-bg-inverse p-6", className)}>
      <h2 id={id} className="type-heading-h4 text-text-inverse">
        Why sell on Vendora
      </h2>
      <ul className="flex flex-col gap-3.5">
        {WHY.map(([icon, text]) => (
          <li key={text} className="flex gap-2.5 type-body-s text-text-inverse">
            <Icon name={icon} size={18} className="mt-px shrink-0" />
            {text}
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** The open step's title: the page moves focus to it when the step changes (OnboardingPage). */
export const STEP_TITLE_ID = "onboarding-step-title";

/** Figma "Form": the step's card (padding 32, gap 20) with "Step 2 of 4", the title (the page's h1) and a line under it. */
export function StepCard({ step, title, intro, children }: { step: StepId; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-5 p-4 sm:p-6 lg:p-8")}>
      <Badge className="self-start">{`Step ${stepNumber(step)} of ${STEPS.length}`}</Badge>
      <div className="flex flex-col gap-2">
        <h1 id={STEP_TITLE_ID} tabIndex={-1} className="type-heading-h3 text-text-primary outline-none sm:type-heading-h2">
          {title}
        </h1>
        <div className="type-body-m text-text-secondary">{intro}</div>
      </div>
      {children}
    </section>
  );
}

/** Figma "Actions": Back (ghost) on the left, the orange Continue on the right; on phones Continue is full width, on top. */
export function StepActions({ back, children }: { back?: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center">
      {back && (
        <Button variant="ghost" size="l" icon="chevron-left" onClick={back} className="max-sm:w-full">
          Back
        </Button>
      )}
      <span className="hidden flex-1 sm:block" />
      {children}
    </div>
  );
}

/** A whole-page message: where the store stands (under review, open, rejected, suspended) or what's needed first. */
export function StatusCard({ icon, tone = "default", title, children, actions }: { icon: IconName; tone?: "default" | "success" | "warning" | "danger"; title: string; children: ReactNode; actions?: ReactNode }) {
  const wrap = { default: "bg-bg-muted text-icon-primary", success: "bg-bg-success-subtle text-icon-success", warning: "bg-bg-warning-subtle text-icon-warning", danger: "bg-bg-danger-subtle text-icon-danger" }[tone];
  return (
    <section className={cn(CARD, "mx-auto flex w-full max-w-[640px] flex-col items-start gap-4 p-5 sm:p-8")}>
      <span aria-hidden className={cn("flex size-12 items-center justify-center rounded-full", wrap)}>
        <Icon name={icon} size={24} />
      </span>
      <h1 className="type-heading-h3 text-text-primary sm:type-heading-h2">{title}</h1>
      <div className="flex flex-col gap-3 type-body-m text-text-secondary">{children}</div>
      {actions && <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row">{actions}</div>}
    </section>
  );
}

/** A note from Vendora's team (why changes were asked for, why a store is suspended), kept as it was written. */
export function Note({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-bg-subtle p-4">
      <p className="type-label-s text-text-primary">{label}</p>
      <p className="type-body-s whitespace-pre-line text-text-primary">{children}</p>
    </div>
  );
}
