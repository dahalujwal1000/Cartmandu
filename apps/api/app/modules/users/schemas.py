import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.modules.users.models import SellerVerificationStatus, UserRole


class SellerProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    business_name: str
    verification_status: SellerVerificationStatus
    slug: str = Field(description="The seller's own shop page, /shops/{slug}")


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str | None
    full_name: str
    phone: str | None = None
    role: UserRole
    is_guest: bool
    seller_profile: SellerProfileResponse | None


class PhoneSignInResponse(BaseModel):
    user: UserResponse
    is_new: bool = Field(description="True when this sign-in created the account")


class GoogleSignInResponse(BaseModel):
    user: UserResponse
    created: bool = Field(description="True when this sign-in created the account")
