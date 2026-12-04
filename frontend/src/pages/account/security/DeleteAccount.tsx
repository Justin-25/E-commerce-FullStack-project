import { useMutation } from "@tanstack/react-query";
import { Fragment, useId, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { maskEmail } from "@/auth/authUtils";
import { rememberAccountDeleted } from "@/auth/accountDeleted";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CONTACT_EMAIL } from "@/pages/legal/legalInfo";
import { ConfirmFields } from "./ConfirmFields";
import { problem } from "./securityApi";
import { useConfirmItsYou } from "./useConfirmItsYou";

type Preview = components["schemas"]["AccountDeletionPreview"];
type Block = components["schemas"]["AccountDeletionBlock"];
type Stage = "blocked" | "confirm" | "sure" | "failed";

/**
 * Figma "Delete account" card and its Modals (F2b-3). What's in the way is shown first, before asking anything; then
 * "Confirm it's you"; then "Delete your account?" with what goes and what stays. One Modal for all the steps, so focus
 * never leaves it in between. Deleted: a full page load to Home, which forgets everything kept in memory for this person
 * (like Sign out), and Home says it worked. The API checks everything again when it deletes.
 */
export function DeleteAccount({ email }: { email: string }) {
  const formId = useId();
  const confirm = useConfirmItsYou();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("blocked");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failure, setFailure] = useState("");
  const show = (s: Stage) => {
    setStage(s);
    setOpen(true);
  };
  const fail = (err: unknown) => {
    setFailure(problem(err));
    show("failed");
  };
  const askWho = () => confirm.begin.mutate(undefined, { onSuccess: (r) => show(r.confirmed ? "sure" : "confirm"), onError: fail });

  const check = useMutation({
    mutationFn: () => unwrap(api.GET("/api/v1/auth/account/deletion")),
    onSuccess: (p) => {
      setPreview(p);
      if (p.blocks.length) show("blocked");
      else askWho();
    },
    onError: fail
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/v1/auth/account")),
    onSuccess: () => {
      rememberAccountDeleted(maskEmail(email));
      window.location.assign("/");
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "REAUTH_REQUIRED") return askWho(); // the 10 minutes ran out meanwhile
      // Something changed since the check (an order placed in another tab): show what's in the way now.
      if (err instanceof ApiError && err.code === "CONFLICT") return check.mutate(undefined, { onSuccess: (p) => (p.blocks.length ? undefined : fail(err)) });
      fail(err);
    }
  });

  const waiting = check.isPending || confirm.begin.isPending;
  const onlyStore = preview?.blocks.length === 1 && preview.blocks[0]?.reason === "has_store";
  const look = {
    blocked: {
      icon: onlyStore ? "store" : "info",
      title: "You can't delete your account yet",
      description: "Take care of what's listed below first. Then you can delete your account here.",
      ...(preview?.blocks.some((b) => b.reason === "has_store") ? { confirmLabel: "Contact support", onConfirm: () => window.location.assign(`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Close my Vendora store")}`) } : {})
    },
    confirm: { icon: "lock", title: "Confirm it's you", description: confirm.describe("delete your account") },
    sure: { tone: "danger", icon: "trash", title: "Delete your account?", description: "This can't be undone. You'll be signed out on every device, and we'll email you a receipt.", confirmLabel: "Delete account", onConfirm: () => remove.mutate() },
    failed: { tone: "danger", title: "That didn't work", description: failure }
  } as const;

  return (
    <section aria-labelledby={`${formId}-title`} className="flex flex-col items-start gap-3 rounded-xl border border-border-danger bg-bg-page p-4 lg:p-6">
      <h2 id={`${formId}-title`} className="type-heading-h4 text-text-danger">
        Delete account
      </h2>
      <p className="type-body-s text-text-secondary">Permanently delete your account and personal details. Past orders are kept without your name. You'll confirm it's you first.</p>
      {/* Not `busy` (disabled) while checking: it must keep focus, so the Modal can give it back when it closes. */}
      <Button variant="danger" size="s" icon="trash" aria-busy={waiting || undefined} onClick={() => !waiting && check.mutate()}>
        Delete account
      </Button>
      <Modal open={open} onOpenChange={setOpen} {...look[stage]} formId={stage === "confirm" ? formId : undefined} busy={confirm.busy || confirm.begin.isPending || check.isPending || remove.isPending}>
        {stage === "blocked" && preview && <Blocks blocks={preview.blocks} />}
        {stage === "confirm" && (
          <form
            id={formId}
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              confirm.submit(() => setStage("sure"));
            }}
          >
            <ConfirmFields {...confirm.fields} />
          </form>
        )}
        {stage === "sure" && preview && <WhatHappens preview={preview} />}
      </Modal>
    </section>
  );
}

/** "VD-21458", "VD-21458 and VD-21460", "VD-1, VD-2, VD-3, VD-4, VD-5 and 2 more"; a number never breaks at its hyphen. */
function numbers(b: Block): ReactNode {
  const shown = (b.orders ?? []).map((o) => o.number);
  const more = (b.total ?? shown.length) - shown.length;
  const last = more > 0 ? ` and ${more} more` : "";
  return shown.map((n, i) => (
    <Fragment key={n}>
      {i === 0 ? "" : i === shown.length - 1 && !last ? " and " : ", "}
      <span className="whitespace-nowrap">{n}</span>
      {i === shown.length - 1 && last}
    </Fragment>
  ));
}

const BLOCK: Record<Block["reason"], (b: Block) => { icon: IconName; title: string; note: ReactNode }> = {
  open_orders: (b) =>
    b.total === 1
      ? { icon: "package", title: "An order that isn't finished", note: <>{numbers(b)}. Pay or cancel it if it's unpaid, or wait for it to arrive.</> }
      : { icon: "package", title: "Orders that aren't finished", note: <>{numbers(b)}. Pay or cancel unpaid orders, and wait for the others to arrive.</> },
  unfinished_refunds: (b) => ({
    icon: "rotate-ccw",
    title: b.total === 1 ? "A refund that isn't finished" : "Refunds that aren't finished",
    note: <>{numbers(b)}. The money is on its way back to you. We&apos;ll email you when it&apos;s sent.</>
  }),
  has_store: () => ({ icon: "store", title: "Your account has a store", note: "Vendora support closes stores, so your buyers and payouts are taken care of. Contact support first." }),
  admin_account: () => ({ icon: "shield-check", title: "This is an admin account", note: "Admin accounts are removed by Vendora's owner, not here." })
};

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {blocks.map((b) => {
        const { icon, title, note } = BLOCK[b.reason](b);
        return (
          <li key={b.reason} className="flex items-start gap-3 rounded-xl bg-bg-subtle p-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-page text-icon-primary">
              <Icon name={icon} size={16} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="type-label-m text-text-primary">{title}</p>
              <p className="type-body-xs text-text-secondary">{note}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Lines({ heading, icon, className, children }: { heading: string; icon: IconName; className: string; children: ReactNode[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="type-label-s text-text-primary">{heading}</h3>
      <ul className="flex flex-col gap-2">
        {children.filter(Boolean).map((line, i) => (
          <li key={i} className="flex items-start gap-2 type-body-s text-text-secondary">
            <Icon name={icon} size={16} className={`mt-0.5 shrink-0 ${className}`} />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Figma "Delete your account?": the lists, with this account's own reviews and store set-up. */
function WhatHappens({ preview }: { preview: Preview }) {
  const { reviews, draftStore } = preview;
  return (
    <>
      <Lines heading="What's deleted" icon="x" className="text-icon-danger">
        {[
          "Your name, email address, phone number and password",
          "Saved addresses, cart, wishlist and followed stores",
          "Sign-in history, Google sign-in and Vendora AI chats",
          draftStore && `Your store set-up “${draftStore}” and its documents`
        ]}
      </Lines>
      <Lines heading="What stays, without your name" icon="check" className="text-icon-secondary">
        {["Past orders and payments, for the sellers' and our records", reviews > 0 && (reviews === 1 ? "Your review, shown as “Deleted user”" : `Your ${reviews} reviews, shown as “Deleted user”`)]}
      </Lines>
      {reviews > 0 && <Alert tone="info">To remove your {reviews === 1 ? "review" : "reviews"} too, delete {reviews === 1 ? "it" : "them"} from your orders first.</Alert>}
    </>
  );
}
