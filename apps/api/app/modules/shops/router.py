from fastapi import APIRouter

from app.core.deps import DbSession
from app.modules.shops import service
from app.modules.shops.schemas import ShopResponse

router = APIRouter(prefix="/shops", tags=["shops"])


@router.get("/{slug}", summary="A seller's public shop page (listings: GET /products?seller=)")
def get_shop(slug: str, session: DbSession) -> ShopResponse:
    return service.shop(session, slug)
