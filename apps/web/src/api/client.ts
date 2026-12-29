import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "./schema";

export const CSRF_COOKIE = "tcn_csrf";
export const CSRF_HEADER = "X-CSRF-Token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const match = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : undefined;
}

/** Double-submit CSRF: echo the readable CSRF cookie in a header on state-changing requests. */
const csrfMiddleware: Middleware = {
  onRequest({ request }) {
    if (!SAFE_METHODS.has(request.method)) {
      const token = readCookie(CSRF_COOKIE);
      if (token) request.headers.set(CSRF_HEADER, token);
    }
    return request;
  },
};

/** Typed API client generated from docs/api/openapi.json. Same-origin; cookies are sent. */
// An absolute origin is required: `new Request("/api/...")` throws outside the browser (tests).
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  credentials: "include",
  // Resolve fetch per call (not once at import) so tests and future interceptors can replace it.
  fetch: (request) => globalThis.fetch(request),
});
api.use(csrfMiddleware);

/** RFC 7807 problem details returned by the API for every error. */
export interface ApiProblem {
  title: string;
  status: number;
  detail: string;
  code: string;
  errors?: { loc: (string | number)[]; msg: string; type: string }[];
}

export class ApiError extends Error {
  readonly problem: ApiProblem;

  constructor(problem: ApiProblem) {
    super(problem.detail);
    this.problem = problem;
  }
}

export function toApiError(error: unknown, status: number): ApiError {
  if (error && typeof error === "object" && "code" in error) {
    return new ApiError(error as ApiProblem);
  }
  return new ApiError({ title: "Error", status, detail: "Unexpected error", code: "unknown" });
}

export type HealthResponse = components["schemas"]["HealthResponse"];
export type User = components["schemas"]["UserResponse"];
export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type LoginRequest = components["schemas"]["LoginRequest"];
export type GoogleSignInRequest = components["schemas"]["GoogleSignInRequest"];
export type LoginCodeVerify = components["schemas"]["LoginCodeVerify"];
export type Category = components["schemas"]["CategoryResponse"];
export type ProductSummary = components["schemas"]["ProductSummary"];
export type Recommendation = components["schemas"]["Recommendation"];
export type Complaint = components["schemas"]["ComplaintOut"];
export type ComplaintIn = components["schemas"]["ComplaintIn"];
export type AdminComplaint = components["schemas"]["AdminComplaint"];
export type TrackedOrder = components["schemas"]["TrackedOrder"];
export type Shop = components["schemas"]["ShopResponse"];
export type Companion = components["schemas"]["Companion"];
export type RecommendationList = components["schemas"]["RecommendationList"];
export type ProductPage = components["schemas"]["ProductPage"];
export type ProductDetail = components["schemas"]["ProductDetail"];
export type Review = components["schemas"]["ReviewOut"];
export type ReviewIn = components["schemas"]["ReviewIn"];
export type ReviewChanges = components["schemas"]["ReviewChanges"];
export type ReviewPage = components["schemas"]["ReviewPage"];
export type ReviewSort = components["schemas"]["ReviewSort"];
export type MyReviewState = components["schemas"]["MyReviewState"];
export type Fit = components["schemas"]["Fit"];
export type FitSummary = components["schemas"]["FitSummary"];
export type Offer = components["schemas"]["OfferResponse"];
export type PricePoint = components["schemas"]["PricePoint"];
export type ProductImage = components["schemas"]["ImageResponse"];
export type ProductSort = components["schemas"]["ProductSort"];
export type SuggestResponse = components["schemas"]["SuggestResponse"];
export type Cart = components["schemas"]["CartResponse"];
export type CartItem = components["schemas"]["CartItemResponse"];
export type CartSellerGroup = components["schemas"]["CartSellerGroup"];
export type Address = components["schemas"]["AddressResponse"];
export type AddressInput = components["schemas"]["AddressInput"];
export type SaveAddressRequest = components["schemas"]["SaveAddressRequest"];
export type LocationsResponse = components["schemas"]["LocationsResponse"];
export type DeliveryEstimate = components["schemas"]["OfferEstimate"];
export type CheckoutQuote = components["schemas"]["CheckoutQuote"];
export type PickupPoint = components["schemas"]["PickupPointOut"];
export type ChatThread = components["schemas"]["ThreadOut"];
export type ChatMessage = components["schemas"]["MessageOut"];
export type ChatReport = components["schemas"]["ChatReportOut"];
export type PickupPointIn = components["schemas"]["PickupPointIn"];
export type AddressSnapshot = components["schemas"]["AddressSnapshot"];
export type PickupPointSnapshot = components["schemas"]["PickupPointSnapshot"];
export type ShipmentQuote = components["schemas"]["ShipmentQuote"];
export type CouponResult = components["schemas"]["CouponResult"];
export type CouponOut = components["schemas"]["CouponOut"];
export type CouponIn = components["schemas"]["CouponIn"];
export type CouponChanges = components["schemas"]["CouponChanges"];
export type CouponPage = components["schemas"]["CouponPage"];
export type NotificationOut = components["schemas"]["NotificationOut"];
export type NotificationPage = components["schemas"]["NotificationPage"];
export type QualityFlag = components["schemas"]["AddressResponse"]["quality_flags"][number];
export type PlaceOrderRequest = components["schemas"]["PlaceOrderRequest"];
export type PlaceOrderResponse = components["schemas"]["PlaceOrderResponse"];
export type PaymentRedirect = components["schemas"]["PaymentRedirect"];
export type PaymentResult = components["schemas"]["PaymentResult"];
export type Refund = components["schemas"]["RefundResponse"];
export type OrderSummary = components["schemas"]["OrderSummary"];
export type OrderDetail = components["schemas"]["OrderDetail"];
export type DeliveryCode = components["schemas"]["DeliveryCode"];
export type DoorProblem = components["schemas"]["DoorProblem"];
export type OrderList = components["schemas"]["OrderList"];
export type OrderStatus = OrderSummary["status"];
export type BuyAgainResult = components["schemas"]["BuyAgainResult"];
export type RiderCashRow = components["schemas"]["RiderCashRow"];
export type LedgerCheck = components["schemas"]["LedgerCheckOut"];
export type LedgerProblem = components["schemas"]["LedgerProblem"];
export type DealItem = components["schemas"]["DealItem"];
export type DealPage = components["schemas"]["DealPage"];
export type SaleEventIn = components["schemas"]["SaleEventIn"];
export type SaleThemeIn = components["schemas"]["SaleThemeIn"];
export type SaleEventOut = components["schemas"]["SaleEventOut"];
export type CurrentSaleOut = components["schemas"]["CurrentSaleOut"];
export type AdminSaleOut = components["schemas"]["AdminSaleOut"];
export type SaleItem = components["schemas"]["SaleItem"];
export type SalePageOut = components["schemas"]["SalePageOut"];
export type SaleOfferIn = components["schemas"]["SaleOfferIn"];
export type SellerSaleOut = components["schemas"]["SellerSaleOut"];
export type CategoryPage = components["schemas"]["CategoryPage"];
export type AdminCategory = components["schemas"]["AdminCategory"];
export type SavedCartItem = components["schemas"]["SavedItemResponse"];
export type RiderTask = components["schemas"]["RiderTaskResponse"];
export type FailureReason = components["schemas"]["FailedRequest"]["reason"];
export type SellerCancel = components["schemas"]["SellerCancel"];
export type SellerOrder = components["schemas"]["SellerOrder"];
export type SellerReturn = components["schemas"]["SellerReturn"];
export type ReturnCase = components["schemas"]["ReturnCase"];
export type SellerListing = components["schemas"]["SellerListing"];
export type ListingPage = components["schemas"]["ListingPage"];
export type ListingView = "all" | "low_stock" | "hidden" | "to_improve";
export type ProductDetailsUpdate = components["schemas"]["ProductDetails"];
export type OfferTerms = components["schemas"]["OfferTerms"];
export type NewListingRequest = components["schemas"]["NewListingRequest"];
export type NewSize = components["schemas"]["NewSize"];
export type OfferUpdate = components["schemas"]["OfferUpdate"];
export type OfferChange = components["schemas"]["OfferChange"];
export type ImportReport = components["schemas"]["ImportReport"];
export type SellerDashboard = components["schemas"]["SellerDashboard"];
export type SalesPoint = components["schemas"]["SalesPoint"];
export type SellerPayouts = components["schemas"]["SellerPayouts"];
export type PayoutEntry = components["schemas"]["PayoutEntry"];
export type AdminOverview = components["schemas"]["AdminOverview"];
export type SellerApplication = components["schemas"]["SellerApplication"];
export type SellerPage = components["schemas"]["SellerPage"];
export type VerificationStatus = SellerApplication["status"];
export type SellerDecision = components["schemas"]["SellerDecision"];
/** What a dispute and a flagged order have in common. */
export type CaseOrder = Pick<
  components["schemas"]["DisputeCase"],
  keyof components["schemas"]["DisputeCase"] & keyof components["schemas"]["FlaggedOrder"]
>;
export type DisputeCase = components["schemas"]["DisputeCase"];
export type FlaggedOrder = components["schemas"]["FlaggedOrder"];
/** What the shop wears: the festival calendar, one festival, or Cartmandu's own look. */
export type ShopLook = components["schemas"]["FestivalLookBody"]["look"];
export type FestivalPick = components["schemas"]["FestivalPick"];
export type FestivalPicks = components["schemas"]["FestivalPicks"];
export type FestivalGift = components["schemas"]["FestivalGift"];
export type FestivalGifts = components["schemas"]["FestivalGifts"];
export type AuditEntry = components["schemas"]["AuditEntry"];
export type AuditEntity = NonNullable<
  NonNullable<paths["/api/v1/admin/audit-log"]["get"]["parameters"]["query"]>["entity_type"]
>;
export type HeldReview = components["schemas"]["HeldReviewOut"];
export type RestockItem = components["schemas"]["RestockItem"];
export type ModelMetrics = components["schemas"]["ModelMetrics"];
export type ReviewFlagCode = HeldReview["flags"][number];
// Seller self-serve ads and analytics (Nepal roadmap N16).
export type AdCampaignStats = components["schemas"]["AdCampaignStats"];
export type SellerCampaignIn = components["schemas"]["SellerCampaignIn"];
export type SellerAnalytics = components["schemas"]["SellerAnalytics"];
export type ProductStats = components["schemas"]["ProductStats"];
