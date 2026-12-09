import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import type { ButtonSize } from "@/components/ui/buttonStyles";
import { cn } from "@/lib/cn";
import { useBuyNow } from "./useCart";

/**
 * "Buy now" on the Product page (Figma: Secondary, next to Add to cart). Puts the option in the cart, then opens
 * checkout; a guest signs in first and comes back to checkout with the cart joined to their account. A refusal (sold
 * out, only 2 left…) shows under the button, in the API's words, and nothing opens.
 */
export function BuyNowButton({ variantId, quantity = 1, size = "m", disabled = false, className }: { variantId: string; quantity?: number; size?: ButtonSize; disabled?: boolean; className?: string }) {
  const buy = useBuyNow();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const onClick = () => {
    setError(null);
    buy.mutate({ variantId, quantity }, { onSuccess: () => void navigate("/checkout"), onError: (err) => setError(err.message) });
  };
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Button variant="secondary" size={size} fullWidth busy={buy.isPending} disabled={disabled} onClick={onClick}>
        Buy now
      </Button>
      {error && (
        <p role="alert" className="type-body-xs text-text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
