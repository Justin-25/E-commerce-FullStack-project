import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import type { SellerStore } from "../onboarding/onboardingState";

/** Why shoppers can't see the products (yet): the store is under review, suspended or wasn't approved. */
export function StoreNote({ store }: { store: SellerStore }) {
  if (store.status === "PENDING" || store.status === "CHANGES_REQUESTED")
    return (
      // White with a border: the info tone's grey is Seller Center's page colour (`!`: cn doesn't drop the tone's own).
      <Alert title="Your products go live once your store is approved" className="bg-bg-page! inset-ring inset-ring-border-default">
        {store.status === "PENDING" ? (
          "Shoppers can't see them yet. We review new stores in 1–2 business days."
        ) : (
          <>
            Our review team asked for changes.{" "}
            <Link to="/seller/store" className="underline">
              See Store settings
            </Link>
            .
          </>
        )}
      </Alert>
    );
  if (store.status === "SUSPENDED")
    return (
      <Alert tone="warning" title="Your store is suspended">
        Your products are hidden from shoppers and can't be changed until the suspension ends.
      </Alert>
    );
  if (store.status === "REJECTED")
    return (
      <Alert tone="danger" title="Your store wasn't approved">
        Products can't be added or changed.
      </Alert>
    );
  return null;
}
