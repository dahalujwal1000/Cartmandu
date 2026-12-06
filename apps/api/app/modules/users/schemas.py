import uuid

from pydantic import BaseModel, ConfigDict

from app.modules.users.models import SellerVerificationStatus, UserRole


class SellerProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    business_name: str
    verification_status: SellerVerificationStatus


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str | None
    full_name: str
    role: UserRole
    is_guest: bool
    seller_profile: SellerProfileResponse | None
