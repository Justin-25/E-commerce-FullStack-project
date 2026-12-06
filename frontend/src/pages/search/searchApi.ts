import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { toApiQuery, type SearchQuery, type SearchState } from "./searchState";

export type SearchResult = components["schemas"]["SearchResult"];
export type Facets = SearchResult["facets"];

/**
 * ["search", <API query>] always holds one SearchResult page. The desktop page, the phone's "Load more" pages and the
 * filter sheet's live count all use this one key, so they share answers: applying the sheet shows results at once. The
 * API lets browsers keep an answer for a minute, so the page does too.
 */
const options = (query: SearchQuery, enabled: boolean) => ({
  queryKey: ["search", query] as const,
  queryFn: () => unwrap(api.GET("/api/v1/products", { params: { query } })),
  staleTime: 60_000,
  // While new choices load, the old results stay on screen (dimmed) instead of jumping back to grey cards.
  placeholderData: keepPreviousData,
  enabled
});

export function useSearch(state: SearchState, page = state.page, enabled = true) {
  return useQuery(options(toApiQuery(state, page), enabled));
}

/** Phones: pages 1 to `upTo` one under the other ("Load more" adds the next), each the same cached page as on desktop. */
export function useSearchPages(state: SearchState, upTo: number, enabled = true) {
  return useQueries({ queries: Array.from({ length: upTo }, (_, i) => options(toApiQuery(state, i + 1), enabled)) });
}

/**
 * The results for a search: tablets and up show page ?page=N; phones show pages 1 to N one under the other ("Load
 * more"), but never more than exist (?page=50 on a 3-page search asks for 3). Every page is the same cached answer either
 * way, so the Search page's heading and these results share it.
 */
export function useResultPages(state: SearchState, paged: boolean) {
  const single = useSearch(state, state.page, paged);
  const firstPage = useSearch(state, 1, !paged);
  const pages = useSearchPages(state, Math.max(1, Math.min(state.page, firstPage.data?.totalPages ?? 1)), !paged);
  const first = paged ? single : pages[0]!;
  return {
    /** Page ?page=N (tablets and up) or page 1 (phones): what the heading, the count and the filters read. */
    first,
    single,
    items: paged ? (single.data?.items ?? []) : pages.flatMap((p) => p.data?.items ?? []),
    loadingMore: !paged && pages.slice(1).some((p) => p.isPending),
    failedPages: paged ? [] : pages.slice(1).filter((p) => p.isError),
    updating: paged ? single.isPlaceholderData : pages.some((p) => p.isPlaceholderData)
  };
}
