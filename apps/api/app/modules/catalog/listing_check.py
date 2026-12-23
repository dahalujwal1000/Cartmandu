"""What makes a product easier to find and to trust. Only the seller who added it can add these.
The rules are here twice, for one product and for the database; a test compares them."""

from typing import Literal

from sqlalchemy import ColumnElement, func, or_

from app.modules.catalog.models import Product

GOOD_PHOTOS = 3
GOOD_DESCRIPTION = 60  # characters

ToAdd = Literal["photos", "description", "name_ne"]


def to_add(product: Product) -> list[ToAdd]:
    missing: dict[ToAdd, bool] = {
        "photos": len(product.images) < GOOD_PHOTOS,
        "description": len(product.description or "") < GOOD_DESCRIPTION,
        "name_ne": not product.name_ne,
    }
    return [what for what, is_missing in missing.items() if is_missing]


def lacks_something() -> ColumnElement[bool]:
    return or_(
        func.jsonb_array_length(Product.images) < GOOD_PHOTOS,
        func.length(func.coalesce(Product.description, "")) < GOOD_DESCRIPTION,
        func.coalesce(Product.name_ne, "") == "",
    )
