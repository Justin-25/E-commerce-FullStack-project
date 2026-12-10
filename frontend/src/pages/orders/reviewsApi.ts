import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { orderKey, type Order } from "@/pages/checkout/checkoutApi";
import { productKey } from "@/pages/product/productApi";
import type { OrderList } from "./ordersState";
import { itemsToReview, newReview, reviewChanges, type Draft, type MyReview, type OrderItem } from "./reviewsState";

/**
 * A review was written, changed or deleted: the order shows it at once (the item's review and "can review"), the list
 * is asked again (its "Write a review" count) and so is the product (its rating and reviews). The product's review
 * pages may still come from the browser's cache for up to a minute (the API lets them be cached for 60 s).
 */
function reviewChanged(client: QueryClient, orderId: string, item: Pick<OrderItem, "id" | "productId">, review: MyReview | null) {
  const packageId = client.getQueryData<Order>(orderKey(orderId))?.packages.find((p) => p.items?.some((i) => i.id === item.id))?.id;
  client.setQueryData<Order>(orderKey(orderId), (order) =>
    order
      ? {
          ...order,
          packages: order.packages.map((p) => ({
            ...p,
            items: p.items?.map((i) => (i.id === item.id ? { ...i, review, canReview: review === null && p.deliveredAt != null } : i))
          }))
        }
      : order
  );
  // The list's count too, so its "Write a review" goes (or comes back) now, not when the list is next asked.
  if (packageId)
    client.setQueriesData<OrderList>({ queryKey: ["orders"] }, (list) =>
      list
        ? {
            ...list,
            items: list.items.map((o) =>
              o.id !== orderId
                ? o
                : { ...o, packages: o.packages.map((p) => (p.id === packageId ? { ...p, reviewableItems: Math.max(0, (p.reviewableItems ?? 0) + (review ? -1 : 1)) } : p)) }
            )
          }
        : list
    );
  if (item.productId) void client.invalidateQueries({ queryKey: productKey(item.productId) });
}

/** The list's "Write a review" counts for this order, from the order itself (the list may be out of date). */
export function syncReviewCounts(client: QueryClient, order: Order) {
  const counts = new Map(order.packages.map((p) => [p.id, itemsToReview(p).length]));
  client.setQueriesData<OrderList>({ queryKey: ["orders"] }, (list) =>
    list
      ? {
          ...list,
          items: list.items.map((o) => (o.id !== order.id ? o : { ...o, packages: o.packages.map((p) => ({ ...p, reviewableItems: counts.get(p.id) ?? p.reviewableItems })) }))
        }
      : list
  );
}

export type WriteOutcome = { item: OrderItem; review: MyReview } | { item: OrderItem; error: unknown };

/**
 * "Submit review" for the rated items of one package: one review each, sent one after another (the API reviews one
 * item per request). Each answer is kept, so a refused one can be fixed while the others stay saved.
 */
export function useWriteReviews(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (rated: { item: OrderItem; draft: Draft }[]): Promise<WriteOutcome[]> => {
      const outcomes: WriteOutcome[] = [];
      for (const { item, draft } of rated) {
        try {
          const { review } = await unwrap(api.POST("/api/v1/reviews", { body: newReview(item.id ?? "", draft) }));
          reviewChanged(client, orderId, item, review);
          outcomes.push({ item, review });
        } catch (error) {
          outcomes.push({ item, error });
        }
      }
      return outcomes;
    },
    // Refused ones too: "already reviewed" (another tab) shows that review once the order is asked again.
    onSettled: (outcomes) => {
      void client.invalidateQueries({ queryKey: ["orders"] });
      if (outcomes?.some((o) => "error" in o)) void client.invalidateQueries({ queryKey: orderKey(orderId) });
    }
  });
}

/** "Save changes": only what changed is sent (nothing changed = nothing to ask). */
export function useEditReview(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, review, draft }: { item: OrderItem; review: MyReview; draft: Draft }): Promise<MyReview> => {
      const changes = reviewChanges(review, draft);
      if (!changes) return review;
      const saved = (await unwrap(api.PATCH("/api/v1/reviews/{id}", { params: { path: { id: review.id } }, body: changes }))).review;
      reviewChanged(client, orderId, item, saved);
      return saved;
    },
    // Deleted in another tab meanwhile (404): the order is asked again, so the item offers Write a review.
    onError: () => void client.invalidateQueries({ queryKey: orderKey(orderId) })
  });
}

/** "Delete review" (after asking): the item can be reviewed again. */
export function useDeleteReview(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, review }: { item: OrderItem; review: MyReview }) => {
      await unwrap(api.DELETE("/api/v1/reviews/{id}", { params: { path: { id: review.id } } }));
      reviewChanged(client, orderId, item, null);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ["orders"] }),
    onError: () => void client.invalidateQueries({ queryKey: orderKey(orderId) })
  });
}
