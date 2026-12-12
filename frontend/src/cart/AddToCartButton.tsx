import { useEffect, useState } from "react";
import type { IconName } from "@/components/icons/Icon";
import { Button } from "@/components/ui/Button";
import type { ButtonSize } from "@/components/ui/buttonStyles";
import { cn } from "@/lib/cn";
import { useAddToCart } from "./useCart";

const ADDED_MS = 2000;

/**
 * "Add to cart" (decided for F4a): after adding, it says "Added" with a check for about 2 seconds and the header's count
 * goes up; no pop-up. A refusal (sold out, only 2 left…) shows right under the button, in the API's words.
 * `title` names the product for screen readers (a page can have many of these buttons).
 */
export function AddToCartButton({
  variantId,
  quantity = 1,
  title,
  size = "m",
  disabled = false,
  className,
  buttonClassName,
  icon,
  label = "Add to cart"
}: {
  variantId: string;
  quantity?: number;
  title: string;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
  /** E.g. a smaller button on phones for cards that change size. */
  buttonClassName?: string;
  /** Shown before the label (Figma's phone bar has the cart icon); a check replaces it once added. */
  icon?: IconName;
  /** The visible words, when there's little room ("Add" in Vendora AI's answers). Screen readers always hear it in full. */
  label?: string;
}) {
  const add = useAddToCart();
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(false), ADDED_MS);
    return () => clearTimeout(timer);
  }, [added]);

  const onClick = () => {
    setError(null);
    setAdded(false);
    add.mutate({ variantId, quantity }, { onSuccess: () => setAdded(true), onError: (err) => setError(err.message) });
  };

  return (
    <div className={cn("relative z-10 flex flex-col gap-1.5", className)}>
      <Button
        size={size}
        fullWidth
        icon={added ? "check" : icon}
        busy={add.isPending}
        disabled={disabled}
        className={buttonClassName}
        onClick={onClick}
        aria-label={`${added ? "Added to cart" : "Add to cart"}: ${title}`}
      >
        {added ? "Added" : label}
      </Button>
      <span role="status" className="sr-only">
        {added ? `${title} was added to your cart.` : ""}
      </span>
      {error && (
        <p role="alert" className="type-body-xs text-text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
