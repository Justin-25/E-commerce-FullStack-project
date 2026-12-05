import { keepPreviousData, useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { Card } from "@/components/catalog/ProductCard";
import { orderSearch, type Product, type ReportReason, type ReviewList, type ReviewSort } from "./productState";

// One key, one shape (CLAUDE.md):
//   ["product", id]                                → ProductDetail
//   ["product", id, "related"]                     → ProductCard[] ("Customers also bought")
//   ["product", id, "reviews", {rating, sort, page}] → ReviewList (one page of 10)
//   ["orders", {q, page}]                          → OrderList (the shopper's orders, for the Report form)
// The API lets browsers keep these for a minute, so the page does too.

export const productKey = (id: string) => ["product", id] as const;

export function useProduct(id: string, enabled = true) {
  return useQuery({
    queryKey: productKey(id),
    queryFn: async (): Promise<Product> => (await unwrap(api.GET("/api/v1/products/{id}", { params: { path: { id } } }))).product,
    staleTime: 60_000,
    enabled
  });
}

export function useRelated(id: string) {
  return useQuery({
    queryKey: [...productKey(id), "related"],
    queryFn: async (): Promise<Card[]> => (await unwrap(api.GET("/api/v1/products/{id}/related", { params: { path: { id } } }))).products,
    staleTime: 60_000
  });
}

export type ReviewQuery = { rating: number | null; sort: ReviewSort };

const reviewOptions = (id: string, { rating, sort }: ReviewQuery, page: number) => ({
  queryKey: [...productKey(id), "reviews", { rating, sort, page }],
  queryFn: async (): Promise<ReviewList> =>
    unwrap(api.GET("/api/v1/products/{id}/reviews", { params: { path: { id }, query: { sort, page, ...(rating ? { rating } : {}) } } })),
  staleTime: 60_000,
  // A new star filter or sort keeps the old reviews on screen (dimmed) until the new ones arrive.
  placeholderData: keepPreviousData
});

/** One page of reviews (desktop page numbers, and the Overview's first two). */
export function useReviews(id: string, query: ReviewQuery, page = 1) {
  return useQuery(reviewOptions(id, query, page));
}

/** Phones: pages 1 to `upTo` one under the other ("Show more reviews" adds the next), the same cached pages as desktop. */
export function useReviewPages(id: string, query: ReviewQuery, upTo: number) {
  return useQueries({ queries: Array.from({ length: upTo }, (_, i) => reviewOptions(id, query, i + 1)) });
}

/** The shopper's orders with this product (searched by its title), for "Your order with this item" in the Report form. */
export function useOrdersWithProduct(title: string, enabled: boolean) {
  const q = orderSearch(title);
  return useQuery({
    queryKey: ["orders", { q, page: 1 }],
    queryFn: async () => unwrap(api.GET("/api/v1/orders", { params: { query: { q, page: 1 } } })),
    staleTime: 60_000,
    enabled,
    // Only placed orders count (the server checks the same); an unpaid one can't be "your order with this item".
    select: (list) => list.items.filter((o) => o.placedAt !== null)
  });
}

export function useReportListing(productId: string) {
  return useMutation({
    mutationFn: (body: { reason: ReportReason; message?: string; orderId?: string }) =>
      unwrap(api.POST("/api/v1/products/{productId}/report", { params: { path: { productId } }, body }))
  });
}
