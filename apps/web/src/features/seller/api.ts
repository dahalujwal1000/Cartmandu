import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  api,
  type ListingView,
  type NewListingRequest,
  type NewSize,
  type OfferTerms,
  type ProductDetailsUpdate,
  type OfferChange,
  type OfferUpdate,
  type SellerCancel,
  type SellerListing,
} from "../../api/client";
import { withSession } from "../cart/api";
import { productQuery } from "../catalog/api";

export const sellerKey = ["seller"] as const;
const listingsKey = [...sellerKey, "listings"] as const;
const dashboardKey = [...sellerKey, "dashboard"] as const;
const returnsKey = [...sellerKey, "returns"] as const;

export type OrderView = "to_ship" | "failed_delivery" | "on_the_way" | "awaiting_payment";

export function useSellerOrders(view: OrderView | null, q: string) {
  return useInfiniteQuery({
    queryKey: [...sellerKey, "orders", view, q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/seller/orders", {
          params: { query: { view, q: q || undefined, offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export function useShipOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    // One key per click: a double click ships once; the server assigns the rider.
    mutationFn: (vars: { orderId: string; key: string }) =>
      withSession(() =>
        api.POST("/api/v1/seller/orders/{order_id}/ship", {
          params: { path: { order_id: vars.orderId }, header: { "Idempotency-Key": vars.key } },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...sellerKey, "orders"] });
      void queryClient.invalidateQueries({ queryKey: dashboardKey });
    },
  });
}

export type CancelReason = SellerCancel["reason"];

/** I cannot send this order: it is cancelled and the buyer gets everything back. */
export function useCannotSend(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SellerCancel) => {
      const key = crypto.randomUUID();
      return withSession(() =>
        api.POST("/api/v1/seller/orders/{order_id}/cancel", {
          params: { path: { order_id: orderId }, header: { "Idempotency-Key": key } },
          body,
        }),
      );
    },
    // The order, the counts, and the stock of what is sold out all changed.
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: sellerKey }),
  });
}

export function useRestock() {
  return useQuery({
    queryKey: [...sellerKey, "restock"],
    queryFn: () => withSession(() => api.GET("/api/v1/seller/restock")),
  });
}

export function useSellerDashboard() {
  return useQuery({
    queryKey: dashboardKey,
    queryFn: () => withSession(() => api.GET("/api/v1/seller/dashboard")),
  });
}

export function useListings(q: string, view: ListingView) {
  return useInfiniteQuery({
    queryKey: [...listingsKey, q, view],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/seller/products", {
          params: { query: { q: q || undefined, view, offset: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** Listings and the dashboard show the same stock and prices, so a change refreshes both. */
/** After a change: the seller's lists, and the page of the product if it looks different now. */
function useRefreshListings(slug?: string) {
  const queryClient = useQueryClient();
  return () => {
    if (slug) void queryClient.invalidateQueries({ queryKey: productQuery(slug).queryKey });
    void queryClient.invalidateQueries({ queryKey: listingsKey });
    void queryClient.invalidateQueries({ queryKey: dashboardKey });
  };
}

export function useUpdateListing() {
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: (vars: { offerId: string; changes: OfferUpdate }) =>
      withSession(() =>
        api.PATCH("/api/v1/seller/offers/{offer_id}", {
          params: { path: { offer_id: vars.offerId } },
          body: vars.changes,
        }),
      ),
    onSuccess: refresh,
  });
}

/** All sizes of a product at once: the shop saves every change, or none. */
export function useUpdateListings() {
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: (offers: OfferChange[]) =>
      withSession(() => api.PATCH("/api/v1/seller/offers", { body: { offers } })),
    onSuccess: refresh,
  });
}

export function useCreateListing() {
  const refresh = useRefreshListings();
  return useMutation<SellerListing, Error, NewListingRequest>({
    mutationFn: (body) => withSession(() => api.POST("/api/v1/seller/products", { body })),
    onSuccess: refresh,
  });
}

/** The seller's own offer for a product that another shop added. */
export function useSellToo(slug: string) {
  const refresh = useRefreshListings(slug);
  return useMutation({
    mutationFn: (body: OfferTerms) =>
      withSession(() =>
        api.POST("/api/v1/seller/products/{slug}/offers", { params: { path: { slug } }, body }),
      ),
    onSuccess: refresh,
  });
}

const SHORTEST_NAME = 3; // below that everything is alike
const LONGEST_NAME = 200;

/** Products that the shop has already under nearly this name. */
export function useSimilar(name: string) {
  const asks = name.length >= SHORTEST_NAME && name.length <= LONGEST_NAME;
  return useQuery({
    queryKey: [...sellerKey, "similar", name],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/seller/products/similar", { params: { query: { name } } }),
      ),
    enabled: asks,
    placeholderData: asks ? keepPreviousData : undefined,
  });
}

/** Correct a product that the seller added. */
export function useChangeDetails(offerId: string, slug: string) {
  const refresh = useRefreshListings(slug);
  return useMutation({
    mutationFn: (body: ProductDetailsUpdate) =>
      withSession(() =>
        api.PATCH("/api/v1/seller/offers/{offer_id}/details", {
          params: { path: { offer_id: offerId } },
          body,
        }),
      ),
    onSuccess: refresh,
  });
}

/** Sizes for a product the seller added, on the terms of one of its listings (ADR 0040). */
export function useAddSizes(offerId: string) {
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: (sizes: NewSize[]) =>
      withSession(() =>
        api.POST("/api/v1/seller/offers/{offer_id}/sizes", {
          params: { path: { offer_id: offerId } },
          body: { sizes },
        }),
      ),
    onSuccess: refresh,
  });
}

/** The file's bytes as they are (FileReader works in every browser and in the test DOM). */
function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}

/** Send the file's bytes untouched, so the server, not the browser, judges the encoding. */
export function useImportCsv() {
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: async (vars: { file: Blob; apply: boolean }) => {
      const bytes = await readBytes(vars.file);
      return withSession(() =>
        api.POST("/api/v1/seller/products/import", {
          params: { query: { dry_run: !vars.apply } },
          // The schema types the CSV body as a string; the bytes go through untouched.
          body: bytes as unknown as string,
          bodySerializer: (body) => body,
          headers: { "Content-Type": "text/csv" },
        }),
      );
    },
    onSuccess: (report) => {
      if (report.applied) refresh();
    },
  });
}

export const EXPORT_FILENAME = "cartmandu-listings.csv";

/** Hand a file that was fetched with the session to the browser as a download. */
function save(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function useDownloadListings() {
  return useMutation({
    mutationFn: async () =>
      save(
        await withSession(() => api.GET("/api/v1/seller/products/export", { parseAs: "blob" })),
        EXPORT_FILENAME,
      ),
  });
}

/** The whole payout history, for the shop's own books. */
export function useDownloadStatement() {
  return useMutation({
    mutationFn: async () =>
      save(
        await withSession(() => api.GET("/api/v1/seller/payouts/statement", { parseAs: "blob" })),
        "cartmandu-payouts.csv",
      ),
  });
}

export function usePayouts() {
  return useInfiniteQuery({
    queryKey: [...sellerKey, "payouts"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/seller/payouts", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** Return requests waiting for me, longest first, a page at a time. */
export function useSellerReturns() {
  return useInfiniteQuery({
    queryKey: [...returnsKey, "waiting"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/seller/returns", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

/** My orders that Cartmandu is deciding, a page at a time. */
export function useSellerDisputes() {
  return useInfiniteQuery({
    queryKey: [...returnsKey, "disputes"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      withSession(() =>
        api.GET("/api/v1/seller/disputes", { params: { query: { offset: pageParam } } }),
      ),
    getNextPageParam: (last) => last.next_offset ?? undefined,
  });
}

export type ReturnStep = "accept" | "refund" | "reject" | "escalate";

/** Take the item back, refund once it is there, reject or send to Cartmandu (ADR 0022, 0042).
 * All but the refund need a note. */
export function useDecideReturn(orderId: string, onDecided: (decision: ReturnStep) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { decision: ReturnStep; note: string | null }) => {
      const key = crypto.randomUUID();
      return withSession(() =>
        api.POST("/api/v1/seller/returns/{order_id}/decision", {
          params: { path: { order_id: orderId }, header: { "Idempotency-Key": key } },
          body,
        }),
      );
    },
    onSuccess: (_, { decision }) => {
      // Said here: a decided case leaves the list, and its form with it, before this is over.
      onDecided(decision);
      void queryClient.invalidateQueries({ queryKey: [...sellerKey, "orders"] });
      void queryClient.invalidateQueries({ queryKey: dashboardKey });
      // Waited for, so an accepted return never shows its old buttons again.
      return queryClient.invalidateQueries({ queryKey: returnsKey });
    },
  });
}

/** The seller's side of a dispute, told once: Cartmandu and the buyer read it (ADR 0042). */
export function useAnswerDispute(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { text: string; photo_ids: string[] }) =>
      withSession(() =>
        api.POST("/api/v1/seller/disputes/{order_id}/answer", {
          params: { path: { order_id: orderId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: returnsKey }),
  });
}

/** Replace the photos of a product this seller added (ADR 0023). */
export function useSetPhotos(offerId: string) {
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: (photoIds: string[]) =>
      withSession(() =>
        api.PUT("/api/v1/seller/offers/{offer_id}/photos", {
          params: { path: { offer_id: offerId } },
          body: { photo_ids: photoIds },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useSellerReviews() {
  return useQuery({
    queryKey: [...sellerKey, "reviews"],
    queryFn: () => withSession(() => api.GET("/api/v1/seller/reviews")),
  });
}

/** Write or edit the seller's public reply to a review (M5). */
export function useReply(reviewId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      withSession(() =>
        api.PUT("/api/v1/seller/reviews/{review_id}/reply", {
          params: { path: { review_id: reviewId } },
          body: { body },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...sellerKey, "reviews"] }),
  });
}
