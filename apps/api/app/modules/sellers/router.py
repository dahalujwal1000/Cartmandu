"""Seller panel endpoints (Phase 3): own orders and shipping (slice 2); listings, CSV import
and export, dashboard and payouts (slice 4, ADR 0010). Sellers only, each scoped to its own data."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status

from app.core.deps import DbSession
from app.core.errors import DomainError
from app.core.rate_limit import RateLimiter
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.catalog.service import ListingView
from app.modules.media import service as media_service
from app.modules.media.schemas import KycDocumentOut, MediaOut
from app.modules.media.uploads import PHOTO_BODY, PhotoUpload
from app.modules.questions import service as questions_service
from app.modules.questions.schemas import SellerQuestionPage
from app.modules.reviews import service as reviews_service
from app.modules.reviews.schemas import ReplyIn, ReviewOut, SellerReviewPage
from app.modules.sellers import cancelling, cases, csv_import, listing_import, service
from app.modules.sellers import payouts as payouts_service
from app.modules.sellers.schemas import (
    MIN_NAME,
    DisputeAnswer,
    ImportReport,
    ListingPage,
    NewListingRequest,
    OffersUpdate,
    OfferTerms,
    OfferUpdate,
    PackingSlip,
    PhotosRequest,
    ProductDetails,
    ReturnDecision,
    SellerCancel,
    SellerDashboard,
    SellerListing,
    SellerOrder,
    SellerOrderList,
    SellerPayouts,
    SellerReturn,
    SellerReturnPage,
    SimilarProduct,
    SizesRequest,
)
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/seller", tags=["seller"])
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]
seller_limiter = RateLimiter("seller", limit=60, window_seconds=60)
import_limiter = RateLimiter("seller-import", limit=10, window_seconds=60)
proof_limiter = RateLimiter("seller-proof-upload", limit=20, window_seconds=60)
LIMITED = [Depends(limit_per_user(seller_limiter))]
CSV_TYPES = ("text/csv", "text/plain", "application/csv", "application/vnd.ms-excel")


class CsvTooLargeError(DomainError):
    status_code = 413
    code = "file_too_large"
    title = "The CSV file is larger than 1 MB"


class NotCsvError(DomainError):
    status_code = 415
    code = "not_csv"
    title = "Send the file as text/csv"


async def csv_body(request: Request) -> bytes:
    """The raw CSV, at most 1 MB (checked before and while reading)."""
    media = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media not in CSV_TYPES:
        raise NotCsvError()
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > csv_import.MAX_BYTES:
        raise CsvTooLargeError()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > csv_import.MAX_BYTES:
            raise CsvTooLargeError()
    return bytes(data)


@router.get(
    "/orders",
    dependencies=LIMITED,
    summary="My orders, newest first; queues to work through start with the soonest last day",
)
def list_orders(
    seller: Seller,
    session: DbSession,
    view: service.OrderView | None = None,
    q: Annotated[str, Query(max_length=100, description="Order number or product")] = "",
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> SellerOrderList:
    return service.list_orders(session, seller.id, view=view, q=q, offset=offset)


@router.post(
    "/orders/{order_id}/ship",
    dependencies=LIMITED,
    summary="Hand the parcel to a rider (assigned automatically)",
)
def ship(
    order_id: uuid.UUID,
    seller: Seller,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> SellerOrder:
    return service.ship(
        session,
        seller.id,
        order_id,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.post(
    "/orders/{order_id}/cancel",
    dependencies=LIMITED,
    summary="Say that I cannot send an order: it is cancelled and the buyer refunded",
)
def cancel_order(
    order_id: uuid.UUID,
    body: SellerCancel,
    seller: Seller,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> SellerOrder:
    return cancelling.cancel(
        session,
        seller.id,
        order_id,
        body,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.get("/returns", dependencies=LIMITED, summary="Returns to decide, longest waiting first")
def list_returns(
    seller: Seller,
    session: DbSession,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> SellerReturnPage:
    return cases.list_returns(session, seller.id, offset=offset)


@router.get("/disputes", dependencies=LIMITED, summary="My orders that Cartmandu is deciding")
def list_disputes(
    seller: Seller,
    session: DbSession,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> SellerReturnPage:
    return cases.list_disputes(session, seller.id, offset=offset)


@router.post(
    "/returns/{order_id}/decision",
    dependencies=LIMITED,
    summary="Accept a return, refund it once the item is back, reject it or send it to Cartmandu",
)
def decide_return(
    order_id: uuid.UUID,
    body: ReturnDecision,
    seller: Seller,
    session: DbSession,
    request: Request,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=100)],
) -> SellerOrder:
    return cases.decide_return(
        session,
        seller.id,
        order_id,
        body,
        idempotency_key=idempotency_key,
        request_id=request.state.request_id,
    )


@router.post(
    "/orders/{order_id}/photos",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_per_user(proof_limiter))],
    summary="Upload a photo for my side of a dispute",
    description="The body is the photo itself, as for `POST /media`. Send its id with the answer "
    "within 24 hours, or it is deleted. Only the buyer, the shop and admins get links to it.",
    openapi_extra=PHOTO_BODY,
)
def add_photo(
    order_id: uuid.UUID, body: PhotoUpload, seller: Seller, session: DbSession
) -> MediaOut:
    return cases.add_photo(session, seller.id, order_id, *body)


@router.post(
    "/disputes/{order_id}/answer",
    dependencies=LIMITED,
    summary="Tell my side of a dispute, once",
)
def answer_dispute(
    order_id: uuid.UUID, body: DisputeAnswer, seller: Seller, session: DbSession
) -> SellerReturn:
    return cases.answer(session, seller.id, order_id, body)


@router.get(
    "/products",
    dependencies=LIMITED,
    summary="My listings (offers), about 25 a page: a page always ends with whole products",
)
def list_products(
    seller: Seller,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100, description="Name, brand or SKU")] = None,
    view: ListingView = "all",
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> ListingPage:
    return service.list_listings(session, seller.id, q=q, view=view, offset=offset)


@router.post(
    "/products",
    dependencies=LIMITED,
    status_code=status.HTTP_201_CREATED,
    summary="List a product the catalogue does not have yet",
)
def create_product(seller: Seller, session: DbSession, body: NewListingRequest) -> SellerListing:
    return service.create_listing(session, seller.id, body)


@router.get(
    "/products/similar",
    dependencies=LIMITED,
    summary="Products the shop may have already, by a name that is nearly the same (at most 3)",
)
def similar_products(
    seller: Seller,
    session: DbSession,
    name: Annotated[str, Query(min_length=MIN_NAME, max_length=200)],
) -> list[SimilarProduct]:
    return service.similar_products(session, seller.id, name)


@router.post(
    "/products/{slug}/offers",
    dependencies=LIMITED,
    status_code=status.HTTP_201_CREATED,
    summary="Sell a product that the shop already has",
    description="With sizes there is a listing for each size sent. The product itself stays as it "
    "is: only the seller who added it can change its photos and sizes.",
)
def sell_too(
    slug: str, seller: Seller, session: DbSession, body: OfferTerms
) -> list[SellerListing]:
    return service.sell_too(session, seller.id, slug, body)


@router.patch(
    "/offers/{offer_id}",
    dependencies=LIMITED,
    summary="Change price, stock, delivery or visibility of my listing",
)
def update_offer(
    offer_id: uuid.UUID, seller: Seller, session: DbSession, body: OfferUpdate
) -> SellerListing:
    return service.update_listing(session, seller.id, offer_id, body)


@router.patch(
    "/offers",
    dependencies=LIMITED,
    summary="Change several of my listings at once, such as all sizes of a product",
)
def update_offers(seller: Seller, session: DbSession, body: OffersUpdate) -> list[SellerListing]:
    return service.update_listings(session, seller.id, body)


@router.post(
    "/offers/{offer_id}/sizes",
    dependencies=LIMITED,
    status_code=status.HTTP_201_CREATED,
    summary="Give a product I added (more) sizes, on the terms of this listing",
    description="A product without sizes comes in these from now on: they replace its listing.",
)
def add_sizes(
    offer_id: uuid.UUID, seller: Seller, session: DbSession, body: SizesRequest
) -> list[SellerListing]:
    return service.add_sizes(session, seller.id, offer_id, body)


@router.put(
    "/offers/{offer_id}/photos",
    dependencies=LIMITED,
    summary="Replace the photos of a product I added (order, remove, main photo first)",
)
def set_photos(
    offer_id: uuid.UUID, seller: Seller, session: DbSession, body: PhotosRequest
) -> SellerListing:
    return service.set_photos(session, seller.id, offer_id, body)


@router.patch(
    "/offers/{offer_id}/details",
    dependencies=LIMITED,
    summary="Correct a product I added: names, brand, description, MRP",
    description="The English name stays once buyers have reviewed the product.",
)
def change_details(
    offer_id: uuid.UUID, seller: Seller, session: DbSession, body: ProductDetails
) -> SellerListing:
    return service.change_details(session, seller.id, offer_id, body)


@router.post(
    "/products/import",
    dependencies=[Depends(limit_per_user(import_limiter))],
    summary="Check (dry_run=true) or apply a listings CSV",
    description="The body is the CSV itself (`text/csv`, UTF-8, at most 1 MB and 1,000 rows). "
    "Nothing is saved unless `dry_run=false` and the whole file is free of problems.",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"text/csv": {"schema": {"type": "string"}}},
        }
    },
)
def import_products(
    seller: Seller,
    session: DbSession,
    data: Annotated[bytes, Depends(csv_body)],
    dry_run: bool = True,
) -> ImportReport:
    return listing_import.import_listings(session, seller.id, data, apply=not dry_run)


@router.get(
    "/products/export",
    dependencies=LIMITED,
    summary="My listings as CSV (the import's format)",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
def export_products(seller: Seller, session: DbSession) -> Response:
    return Response(
        content=listing_import.export_listings(session, seller.id),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="cartmandu-listings.csv"'},
    )


@router.get("/dashboard", dependencies=LIMITED, summary="Orders to act on, sales, low stock")
def dashboard(seller: Seller, session: DbSession) -> SellerDashboard:
    return service.dashboard(session, seller.id)


@router.get("/payouts", dependencies=LIMITED, summary="Money that is mine, on hold, held in escrow")
def payouts(
    seller: Seller,
    session: DbSession,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> SellerPayouts:
    return payouts_service.page(session, seller.id, offset=offset)


@router.get(
    "/payouts/statement",
    dependencies=LIMITED,
    summary="My whole payout history as CSV",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
def payout_statement(seller: Seller, session: DbSession) -> Response:
    return Response(
        content=payouts_service.statement(session, seller.id),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="cartmandu-payouts.csv"'},
    )


@router.get("/reviews", dependencies=LIMITED, summary="Reviews of what I sold, newest first")
def list_reviews(
    seller: Seller, session: DbSession, offset: Annotated[int, Query(ge=0, le=100_000)] = 0
) -> SellerReviewPage:
    return reviews_service.seller_reviews(session, seller.id, offset=offset)


@router.put(
    "/reviews/{review_id}/reply",
    dependencies=LIMITED,
    summary="Write or edit my public reply to a review of my sale",
)
def reply(review_id: uuid.UUID, seller: Seller, session: DbSession, body: ReplyIn) -> ReviewOut:
    return reviews_service.reply(session, seller.id, review_id, body.body)


@router.get(
    "/questions", dependencies=LIMITED, summary="Questions about what I sell, unanswered first"
)
def list_questions(
    seller: Seller, session: DbSession, offset: Annotated[int, Query(ge=0, le=100_000)] = 0
) -> SellerQuestionPage:
    return questions_service.for_seller(session, seller.id, offset=offset)


@router.get(
    "/orders/{order_id}/slip",
    dependencies=LIMITED,
    summary="A printable packing slip: items, delivery address and cash to collect",
)
def packing_slip(order_id: uuid.UUID, seller: Seller, session: DbSession) -> PackingSlip:
    return service.packing_slip(session, seller.id, order_id)


# --- PAN/VAT certificate for verification (Nepal roadmap N12) ----------------------------------

kyc_limiter = RateLimiter("seller-kyc", limit=10, window_seconds=60)


async def kyc_body(request: Request) -> tuple[bytes, str]:
    """The raw document, at most 5 MB (checked before and while reading)."""
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type not in media_service.KYC_TYPES:
        raise media_service.NotADocumentError()
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > media_service.MAX_BYTES:
        raise media_service.DocumentTooLargeError()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > media_service.MAX_BYTES:
            raise media_service.DocumentTooLargeError()
    return bytes(data), media_type


@router.post(
    "/kyc-document",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_per_user(kyc_limiter))],
    summary="Upload my PAN or VAT certificate for verification (replaces any earlier one)",
    description="The body is the file itself: `image/jpeg`, `image/png` or `application/pdf`, at "
    "most 5 MB. Only admins can open it, on the verification screen; it is deleted 30 days after "
    "their decision.",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                t: {"schema": {"type": "string", "format": "binary"}}
                for t in media_service.KYC_TYPES
            },
        }
    },
)
def upload_kyc_document(
    seller: Seller,
    body: Annotated[tuple[bytes, str], Depends(kyc_body)],
    session: DbSession,
) -> KycDocumentOut:
    data, media_type = body
    return media_service.store_kyc(session, seller.id, data, media_type)


@router.get(
    "/kyc-document",
    summary="Whether my verification document is on file (never the file itself)",
)
def my_kyc_document(seller: Seller, session: DbSession) -> KycDocumentOut | None:
    return media_service.kyc_document(session, seller.id)
