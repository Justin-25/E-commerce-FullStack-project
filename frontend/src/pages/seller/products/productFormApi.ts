import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { ProductInput, SellerProduct } from "./productFormState";

/**
 * One key, one shape: ["seller-product", id] is always a SellerProduct (the Edit product form). The list's pages live
 * under ["seller-products", view] (productsApi.ts), so a save or delete refreshes those.
 */
export const productKey = (id: string) => ["seller-product", id] as const;
const LIST_KEY = ["seller-products"] as const;

/** GET /seller/products/{id}: the product as the form edits it. */
export function useSellerProduct(id: string | undefined) {
  return useQuery({
    queryKey: productKey(id ?? ""),
    enabled: Boolean(id),
    queryFn: async (): Promise<SellerProduct> => (await unwrap(api.GET("/api/v1/seller/products/{id}", { params: { path: { id: id ?? "" } } }))).product
  });
}

/** Add product (POST) or Save changes (PUT): the answer is the saved product, kept for the form and the list. */
export function useSaveProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string | null; body: ProductInput }): Promise<SellerProduct> =>
      id
        ? (await unwrap(api.PUT("/api/v1/seller/products/{id}", { params: { path: { id } }, body }))).product
        : (await unwrap(api.POST("/api/v1/seller/products", { body }))).product,
    onSuccess: (product) => {
      client.setQueryData(productKey(product.id), product);
      void client.invalidateQueries({ queryKey: LIST_KEY });
    }
  });
}

/** Delete product (only one that never sold). The caller leaves the page first, then forgets the product. */
export function useDeleteProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/api/v1/seller/products/{id}", { params: { path: { id } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: LIST_KEY })
  });
}
