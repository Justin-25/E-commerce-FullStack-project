import { useId, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { Alert } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { RadioCards } from "@/components/ui/RadioCards";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { useOrdersWithProduct, useReportListing } from "./productApi";
import { REPORT_REASONS, REPORT_SENT, orderLabel, reportOutcome, type Product, type ReportOutcome, type ReportReason } from "./productState";

type Field = "reason" | "message" | "orderId";
type Result = Extract<ReportOutcome, { kind: "result" }>;

/**
 * "Report this listing" (Figma "Report Listing Modal"): a reason, an optional note and, for shoppers who bought it, which
 * order. Signed out, the link opens sign in and comes back here. What happened is shown in the same Modal afterwards
 * (CLAUDE.md); field problems stay next to their fields.
 */
export function ReportListing({ product }: { product: Product }) {
  const me = useMe().data;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [message, setMessage] = useState("");
  const [orderId, setOrderId] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const report = useReportListing(product.id);
  // Only when the form is open and someone is signed in: their orders with this product, for the optional list.
  const orders = useOrdersWithProduct(product.title, open && Boolean(me));

  const start = () => {
    if (!me) return void navigate(withNext("/sign-in", safeNext(pathname + search)));
    setReason(null);
    setMessage("");
    setOrderId("");
    setErrors({});
    setProblem(null);
    setResult(null);
    setOpen(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setErrors({ reason: "Choose a reason." });
      form.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
      return;
    }
    setErrors({});
    setProblem(null);
    report.mutate(
      { reason, ...(message.trim() ? { message: message.trim() } : {}), ...(orderId ? { orderId } : {}) },
      {
        onSuccess: () => setResult(REPORT_SENT as Result),
        onError: (err) => {
          const outcome = reportOutcome(err);
          if (outcome.kind === "result") setResult(outcome);
          else if (outcome.kind === "fields") setErrors(outcome.fields);
          else setProblem(outcome.message);
        }
      }
    );
  };

  const without = (field: Field) =>
    setErrors((e) => {
      const next = { ...e };
      delete next[field];
      return next;
    });
  const choices = orders.data ?? [];

  return (
    <>
      <button type="button" onClick={start} className="self-start rounded-sm type-body-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
        Report this listing
      </button>
      {result ? (
        <Modal open={open} onOpenChange={setOpen} tone={result.tone} title={result.title} description={result.description} />
      ) : (
        <Modal
          open={open}
          onOpenChange={setOpen}
          icon={null}
          size="l"
          title="Report this listing"
          description="Vendora's team reviews every report. The seller isn't told who reported it."
          formId={formId}
          confirmLabel="Send report"
          confirmVariant="primary"
          busy={report.isPending}
        >
          <form ref={form} id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
            {problem && (
              <Alert tone="danger" role="alert" title="Your report wasn't sent">
                {problem}
              </Alert>
            )}
            <RadioCards
              legend="Why are you reporting this listing?"
              hideLegend
              value={reason}
              onChange={(r) => {
                setReason(r);
                without("reason");
              }}
              options={REPORT_REASONS.map((r) => ({ value: r.value, title: r.title, description: r.description }))}
              error={errors.reason}
            />
            <TextAreaField
              label="Tell us more (optional)"
              maxLength={1000}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                without("message");
              }}
              error={errors.message}
            />
            {choices.length > 0 && (
              <SelectField
                label="Your order with this item (optional)"
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  without("orderId");
                }}
                helper="It helps us see you bought it."
                error={errors.orderId}
              >
                <option value="">None</option>
                {choices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {orderLabel(o)}
                  </option>
                ))}
              </SelectField>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}
