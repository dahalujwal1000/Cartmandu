"""Ads (ADR 0032). HTTP only: the visitor cookie, then the service."""

import secrets
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, Request, Response, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.ads import service
from app.modules.ads.schemas import (
    AdCampaignStats,
    AdEventIn,
    AdReviewIn,
    HomeAds,
    SellerCampaignIn,
)
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.users.service import User, UserRole

router = APIRouter(tags=["ads"])
VISITOR_COOKIE = "tcn_vid"
VISITOR_DAYS = 90  # the frequency cap needs only a day; the cookie expires well before a year

events_limiter = RateLimiter("ad-events", limit=120, window_seconds=60)
admin_limiter = RateLimiter("admin-ads", limit=60, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
Seller = Annotated[User, Depends(require_roles(UserRole.SELLER))]
seller_limiter = RateLimiter("seller-ads", limit=30, window_seconds=60)
SELLER_LIMITED = [Depends(limit_per_user(seller_limiter))]


def _visitor(response: Response, token: str | None) -> str:
    """An anonymous, random id in an httpOnly cookie, for the frequency cap and click limits."""
    if not token or len(token) > 64:
        token = secrets.token_urlsafe(24)
        response.set_cookie(
            VISITOR_COOKIE,
            token,
            max_age=VISITOR_DAYS * 86_400,
            httponly=True,
            samesite="lax",
            secure=get_settings().cookie_secure,
            path="/api/v1/ads",
        )
    return service.visitor_hash(token)


@router.get("/ads/home", summary="What fills each home page ad slot (empty slots are null)")
def home_ads(
    response: Response,
    session: DbSession,
    tcn_vid: Annotated[str | None, Cookie()] = None,
) -> HomeAds:
    response.headers["Cache-Control"] = "no-store"
    return service.home_ads(session, _visitor(response, tcn_vid))


@router.post(
    "/ads/events",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(events_limiter.dependency())],
    summary="Count an ad impression (seen for a second) or click",
)
def ad_event(
    body: AdEventIn,
    session: DbSession,
    tcn_vid: Annotated[str | None, Cookie()] = None,
) -> None:
    # No visitor cookie: not from a page that showed the ad (SameSite=Lax blocks other sites).
    if tcn_vid and len(tcn_vid) <= 64:
        service.record_event(session, body.token, body.kind, service.visitor_hash(tcn_vid))


@router.get(
    "/admin/ads",
    dependencies=[Depends(limit_per_user(admin_limiter))],
    summary="Every campaign with impressions, clicks and spend (reported, never charged)",
)
def admin_ads(admin: Admin, session: DbSession) -> list[AdCampaignStats]:
    return service.campaign_stats(session)


@router.post(
    "/admin/ads/{campaign_id}/review",
    dependencies=[Depends(limit_per_user(admin_limiter))],
    summary="Approve a seller's campaign, or reject it with a note (audited)",
)
def admin_ad_review(
    campaign_id: uuid.UUID, body: AdReviewIn, admin: Admin, session: DbSession, request: Request
) -> list[AdCampaignStats]:
    admin_service.review_ad(
        session,
        admin.id,
        campaign_id,
        body.decision,
        body.note,
        request_id=request.state.request_id,
    )
    return service.campaign_stats(session)


# --- Seller self-serve (Nepal roadmap N16, ADR 0037) -------------------------------------------


@router.get(
    "/seller/ads",
    dependencies=SELLER_LIMITED,
    summary="The seller's campaigns: review status, impressions, clicks, spend (never charged)",
)
def seller_ads(user: Seller, session: DbSession) -> list[AdCampaignStats]:
    return service.campaign_stats(session, advertiser_id=user.id)


@router.post(
    "/seller/ads",
    status_code=status.HTTP_201_CREATED,
    dependencies=SELLER_LIMITED,
    summary="Create a campaign for your own in-stock products; it waits for an admin",
)
def create_seller_ad(body: SellerCampaignIn, user: Seller, session: DbSession) -> AdCampaignStats:
    return service.create_seller_campaign(session, user.id, body)


@router.post(
    "/seller/ads/{campaign_id}/{action}",
    dependencies=SELLER_LIMITED,
    summary="Pause or resume your own campaign",
)
def seller_ad_toggle(
    campaign_id: uuid.UUID, action: Literal["pause", "resume"], user: Seller, session: DbSession
) -> AdCampaignStats:
    return service.seller_set_active(session, user.id, campaign_id, action == "resume")


@router.post(
    "/admin/ads/{campaign_id}/{action}",
    dependencies=[Depends(limit_per_user(admin_limiter))],
    summary="Pause or resume a campaign (audited)",
)
def admin_ad_toggle(
    campaign_id: uuid.UUID,
    action: Literal["pause", "resume"],
    admin: Admin,
    session: DbSession,
    request: Request,
) -> list[AdCampaignStats]:
    admin_service.set_ad_active(
        session, admin.id, campaign_id, action == "resume", request_id=request.state.request_id
    )
    return service.campaign_stats(session)
