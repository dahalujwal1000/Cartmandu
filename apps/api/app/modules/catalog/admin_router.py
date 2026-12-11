"""Admin categories (Nepal roadmap N10): create, rename, hide, reorder, delete. Audited."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter
from app.modules.admin import service as admin_service
from app.modules.auth.dependencies import limit_per_user, require_roles
from app.modules.catalog import service
from app.modules.catalog.schemas import AdminCategory, CategoryIn, CategoryReorder, CategoryUpdate
from app.modules.users.service import User, UserRole

router = APIRouter(prefix="/admin/categories", tags=["admin"])

write_limiter = RateLimiter("category-write", limit=60, window_seconds=60)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
WRITES = [Depends(limit_per_user(write_limiter))]


@router.get("", summary="Every category, hidden ones too, with product counts")
def list_categories(session: DbSession, _: Admin) -> list[AdminCategory]:
    return service.admin_categories(session)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    dependencies=WRITES,
    summary="Create a category or subcategory (audited)",
)
def create_category(
    session: DbSession, admin: Admin, body: CategoryIn, request: Request
) -> AdminCategory:
    return admin_service.create_category(
        session, admin.id, body, request_id=request.state.request_id
    )


@router.post("/reorder", dependencies=WRITES, summary="Order sibling categories (audited)")
def reorder(
    session: DbSession, admin: Admin, body: CategoryReorder, request: Request
) -> list[AdminCategory]:
    return admin_service.reorder_categories(
        session, admin.id, body.ids, request_id=request.state.request_id
    )


@router.patch(
    "/{category_id}", dependencies=WRITES, summary="Rename, hide or show a category (audited)"
)
def update_category(
    session: DbSession,
    admin: Admin,
    category_id: uuid.UUID,
    body: CategoryUpdate,
    request: Request,
) -> AdminCategory:
    return admin_service.update_category(
        session, admin.id, category_id, body, request_id=request.state.request_id
    )


@router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=WRITES,
    summary="Delete an empty category (audited); one with products can only be hidden",
)
def delete_category(
    session: DbSession, admin: Admin, category_id: uuid.UUID, request: Request
) -> Response:
    admin_service.delete_category(
        session, admin.id, category_id, request_id=request.state.request_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
