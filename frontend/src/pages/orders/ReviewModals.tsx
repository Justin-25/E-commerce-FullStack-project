import { useId, useRef, useState, type FormEvent } from "react";
import { useMe } from "@/auth/session";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { cn } from "@/lib/cn";
import type { Order, OrderPackage } from "@/pages/checkout/checkoutApi";
import { Thumb } from "./OrderParts";
import { useDeleteReview, useEditReview, useWriteReviews } from "./reviewsApi";
import {
  REVIEW_BODY_MAX,
  REVIEW_TITLE_MAX,
  STAR_WORDS,
  draftOf,
  reviewChanges,
  reviewProblem,
  reviewSubtitle,
  shortName,
  thanksText,
  type Draft,
  type MyReview,
  type OrderItem,
  type ReviewField,
  type ReviewProblem
} from "./reviewsState";

/** After a refused Submit: the first field marked wrong (or the message box) gets focus, once React has drawn it. */
function focusFirstProblem(form: HTMLFormElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-problem]')?.focus());
}

/**
 * Figma's stars: five radio buttons drawn as 28 px stars, so the keyboard works like any choice (arrows move it) and a
 * screen reader hears "4 stars, Very good". Pointing at a star previews it; the word beside them says what it means.
 */
function StarPicker({ name, legend, value, onChange, error }: { name: string; legend: string; value: number; onChange: (n: number) => void; error?: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const errorId = useId();
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="flex flex-col gap-1.5">
      <legend className="sr-only">{legend}</legend>
      <div className="flex items-center gap-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            onMouseEnter={() => setHover(n)}
            className="cursor-pointer rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-border-focus"
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}, ${STAR_WORDS[n]}`}
              aria-invalid={error ? true : undefined}
              className="sr-only"
            />
            <Icon name={n <= shown ? "star-filled" : "star"} size={28} className={n <= shown ? "text-icon-rating" : "text-icon-secondary"} />
          </label>
        ))}
        <span aria-hidden className="ml-1 type-body-s text-text-secondary">
          {STAR_WORDS[shown]}
        </span>
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} />
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** The item being reviewed: its photo, name and option (Figma: 48 px photo, Label/S, Body/XS). */
function ItemHead({ item }: { item: OrderItem }) {
  return (
    <div className="flex items-center gap-3">
      <Thumb url={item.imageUrl} className="size-12" />
      <p className="flex min-w-0 flex-col gap-0.5">
        <span className="type-label-s text-text-primary">{item.title}</span>
        <span className="type-body-xs text-text-secondary">{item.variantName}</span>
      </p>
    </div>
  );
}

/** Figma's title and text boxes, shown once the item has stars. */
function ReviewText({ draft, onChange, errors }: { draft: Draft; onChange: (field: "title" | "body", value: string) => void; errors: ReviewProblem["fields"] }) {
  return (
    <>
      <FormField label="Title (optional)" value={draft.title} maxLength={REVIEW_TITLE_MAX} onChange={(e) => onChange("title", e.target.value)} error={errors.title} />
      <TextAreaField label="Your review (optional)" rows={4} value={draft.body} maxLength={REVIEW_BODY_MAX} onChange={(e) => onChange("body", e.target.value)} error={errors.body} />
    </>
  );
}

/** A problem without one field's message (that field was just changed) and without the item's message. */
function clearField(p: ReviewProblem, field: ReviewField): ReviewProblem {
  const fields = { ...p.fields };
  delete fields[field];
  return { fields, message: null };
}
const withoutProblem = (problems: Record<string, ReviewProblem>, id: string, field: ReviewField) => {
  const p = problems[id];
  return p ? { ...problems, [id]: clearField(p, field) } : problems;
};

type WriteProps = { open: boolean; onOpenChange: (open: boolean) => void; order: Pick<Order, "id" | "number">; pkg: OrderPackage; items: OrderItem[] };

/**
 * "Write a review" (Figma, a bottom sheet on phones): one block per item of the package still to review. Items without
 * stars are skipped; each rated item is its own review. If some are refused, the saved ones say "Review saved" and the
 * others keep their answers with the reason next to them. Afterwards the same Modal thanks the shopper (project rule).
 * Rendered with a new key each time it opens, so it starts empty.
 */
export function WriteReviewModal({ open, onOpenChange, order, pkg, items }: WriteProps) {
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const name = shortName(useMe().data?.name ?? "");
  const write = useWriteReviews(order.id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(items.map((i) => [i.id ?? "", draftOf(null)])));
  const [saved, setSaved] = useState<string[]>([]);
  const [problems, setProblems] = useState<Record<string, ReviewProblem>>({});
  const [noStars, setNoStars] = useState(false);
  const [thanks, setThanks] = useState<number | null>(null);
  const draft = (id: string) => drafts[id] ?? draftOf(null);
  const refused = Object.keys(problems).length;

  const change = (id: string, field: ReviewField, value: number | string) => {
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? draftOf(null)), [field]: value } }));
    setProblems((p) => withoutProblem(p, id, field));
    if (field === "rating") setNoStars(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const rated = items.filter((i) => i.id && !saved.includes(i.id) && draft(i.id).rating > 0).map((i) => ({ item: i, draft: draft(i.id ?? "") }));
    if (rated.length === 0) {
      if (saved.length > 0) return setThanks(saved.length);
      setNoStars(true);
      focusFirstProblem(form.current);
      return;
    }
    write.mutate(rated, {
      onSuccess: (outcomes) => {
        const nowSaved = [...saved, ...outcomes.flatMap((o) => ("review" in o && o.item.id ? [o.item.id] : []))];
        const next: Record<string, ReviewProblem> = {};
        for (const o of outcomes) if ("error" in o && o.item.id) next[o.item.id] = reviewProblem(o.error);
        setSaved(nowSaved);
        setProblems(next);
        if (Object.keys(next).length === 0) setThanks(nowSaved.length);
        else focusFirstProblem(form.current);
      }
    });
  };

  if (thanks !== null) {
    const t = thanksText(thanks, name);
    return <Modal open={open} onOpenChange={onOpenChange} tone="success" title={t.title} description={t.description} />;
  }
  const firstOpen = items.find((i) => i.id && !saved.includes(i.id));
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon={null}
      size="l"
      title="Write a review"
      description={reviewSubtitle(order, pkg)}
      formId={formId}
      confirmLabel="Submit review"
      confirmVariant="primary"
      busy={write.isPending}
    >
      <form ref={form} id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
        {refused > 0 && (
          <Alert tone="danger" role="alert" title={refused === 1 ? "A review wasn't saved" : `${refused} reviews weren't saved`}>
            {saved.length > 0 ? "The others are saved. " : ""}See what's marked below, then press Submit review again.
          </Alert>
        )}
        {items.map((i, k) => {
          const id = i.id ?? "";
          const d = draft(id);
          const p = problems[id];
          return (
            <div key={id} className={cn("flex flex-col gap-3", k > 0 && "border-t border-border-default pt-5")}>
              <ItemHead item={i} />
              {saved.includes(id) ? (
                <p className="flex items-center gap-1.5 type-label-s text-text-success">
                  <Icon name="circle-check" size={16} />
                  Review saved
                </p>
              ) : (
                <>
                  <StarPicker
                    name={`stars-${id}`}
                    legend={`Your rating for ${i.title}`}
                    value={d.rating}
                    onChange={(n) => change(id, "rating", n)}
                    error={noStars && i === firstOpen ? (items.length > 1 ? "Tap a star to rate at least one item." : "Tap a star to rate this item.") : p?.fields.rating}
                  />
                  {d.rating > 0 && <ReviewText draft={d} onChange={(field, v) => change(id, field, v)} errors={p?.fields ?? {}} />}
                  {p?.message && (
                    <p data-problem tabIndex={-1} className="flex items-center gap-1.5 type-body-xs text-text-danger outline-none">
                      <Icon name="circle-x" size={14} />
                      {p.message}
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
        <p className="type-body-xs text-text-secondary">Shown on the product page as “{name}” with a Verified purchase badge. You can edit or delete it any time.</p>
      </form>
    </Modal>
  );
}

type EditProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  item: OrderItem;
  review: MyReview;
  /** Saved or deleted: the page closes the Modal and says so. */
  onDone: (what: "saved" | "deleted") => void;
};

/**
 * "Edit review" (decided for F4d; Figma has no screen for it yet): the same stars and boxes, filled in. "Delete review"
 * turns this Modal into the danger question (project rule: confirmations in the shared Modal), so only one is ever open.
 * A review hidden by moderation says so; editing keeps it hidden.
 */
export function EditReviewModal({ open, onOpenChange, orderId, item, review, onDone }: EditProps) {
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const edit = useEditReview(orderId);
  const remove = useDeleteReview(orderId);
  const [draft, setDraft] = useState<Draft>(() => draftOf(review));
  const [problem, setProblem] = useState<ReviewProblem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const change = (field: ReviewField, value: number | string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setProblem((p) => (p ? clearField(p, field) : null));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Nothing changed: there is nothing to ask the server or to say.
    if (!reviewChanges(review, draft)) return onOpenChange(false);
    edit.mutate(
      { item, review, draft },
      {
        onSuccess: () => onDone("saved"),
        onError: (err) => {
          setProblem(reviewProblem(err));
          focusFirstProblem(form.current);
        }
      }
    );
  };

  if (deleting)
    return (
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        tone="danger"
        icon="trash"
        title="Delete your review?"
        description={`It comes off the page for ${item.title}, and the product's rating is worked out again without it. You can write a new one later.`}
        confirmLabel="Delete review"
        cancelLabel="Keep review"
        onConfirm={() => remove.mutate({ item, review }, { onSuccess: () => onDone("deleted") })}
        busy={remove.isPending}
      >
        {remove.isError && (
          <Alert tone="danger" role="alert" title="Your review wasn't deleted">
            {remove.error.message}
          </Alert>
        )}
      </Modal>
    );

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon={null}
      size="l"
      title="Edit your review"
      formId={formId}
      confirmLabel="Save changes"
      confirmVariant="primary"
      busy={edit.isPending}
    >
      <form ref={form} id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {review.status === "HIDDEN" && (
          <Alert tone="warning" title="Hidden from the product page">
            Vendora's moderators took this review off the product page. You can still edit or delete it, but it stays hidden.
          </Alert>
        )}
        {problem?.message && (
          <div data-problem tabIndex={-1} className="outline-none">
            <Alert tone="danger" role="alert" title="Your changes weren't saved">
              {problem.message}
            </Alert>
          </div>
        )}
        <ItemHead item={item} />
        <StarPicker name={`edit-stars-${review.id}`} legend={`Your rating for ${item.title}`} value={draft.rating} onChange={(n) => change("rating", n)} error={problem?.fields.rating} />
        <ReviewText draft={draft} onChange={change} errors={problem?.fields ?? {}} />
        <div>
          {/* Like Remove on Addresses: a plain ghost button with the bin; the danger question that follows is in red. */}
          <Button variant="ghost" size="s" icon="trash" onClick={() => setDeleting(true)} disabled={edit.isPending} className="-ml-2.5">
            Delete review
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Figma's ghost "Write a review" with a star. While the order loads it says so (aria-busy) but isn't disabled, so it
 * keeps focus and the Modal can give focus back to it when it closes.
 */
export function WriteReviewButton({ id, busy, error, onClick, describedBy, size = "s" }: { id: string; busy: boolean; error?: string | null; onClick: () => void; describedBy?: string; size?: "s" | "m" }) {
  return (
    <span className="flex flex-col gap-1">
      <Button id={id} variant="ghost" size={size} icon={busy ? "loader" : "star"} aria-busy={busy || undefined} aria-describedby={describedBy} onClick={() => !busy && onClick()}>
        Write a review
      </Button>
      {error && (
        <span role="alert" className="type-body-xs text-text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
