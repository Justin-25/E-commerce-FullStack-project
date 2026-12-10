import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { ProductsView, SellerProductList } from "./productsState";

/** One key, one shape: everything under ["seller-products"] is a SellerProductList (a page of Seller Center's list). */
export const productsKey = (view: ProductsView) => ["seller-products", view] as const;

/** One page of "My products". While another page or tab loads, the last one stays on screen (dimmed). */
export function useSellerProducts(view: ProductsView) {
  return useQuery({
    queryKey: productsKey(view),
    queryFn: async (): Promise<SellerProductList> =>
      unwrap(
        api.GET("/api/v1/seller/products", {
          params: { query: { tab: view.tab, q: view.q || undefined, category: view.category ? [view.category] : undefined, page: view.page } }
        })
      ),
    placeholderData: keepPreviousData
  });
}
