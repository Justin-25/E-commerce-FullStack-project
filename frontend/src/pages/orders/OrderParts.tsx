import { useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import type { ButtonSize } from "@/components/ui/buttonStyles";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";
import { useBuyAgain } from "./ordersApi";

/** "Buy again": the order's items go back into the cart, then the Cart page (which says what couldn't be added). */
export function BuyAgainButton({ order, size = "s", fullWidth, className }: { order: { id: string; number: string }; size?: ButtonSize; fullWidth?: boolean; className?: string }) {
  const buy = useBuyAgain(order);
  const navigate = useNavigate();
  return (
    <span className={cn("flex flex-col gap-1", className)}>
      <Button variant="outline" size={size} fullWidth={fullWidth} busy={buy.isPending} onClick={() => buy.mutate(undefined, { onSuccess: () => void navigate("/cart") })}>
        Buy again
      </Button>
      {buy.isError && (
        <span role="alert" className="type-body-xs text-text-danger">
          {buy.error.message}
        </span>
      )}
    </span>
  );
}

/** A product photo in an order (decorative: the item's name is written beside it). */
export function Thumb({ url, className }: { url: string | null | undefined; className?: string }) {
  return (
    <span className={cn("block shrink-0 overflow-hidden rounded-md bg-bg-muted", className)}>
      {url && <img src={url} alt="" width={112} height={112} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
    </span>
  );
}
