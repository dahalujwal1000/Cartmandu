from typing import Annotated, Literal, Self

from pydantic import BaseModel, EmailStr, Field, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
BusinessName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)
]
# Nepal PAN/VAT numbers are 9 digits. Fixtures and seeds use synthetic numbers only.
PanVatNumber = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{9}$")]


class RegisterRequest(BaseModel):
    email: EmailStr
    # Passwords are never stripped or altered. The upper bound limits hashing cost.
    password: str = Field(min_length=8, max_length=128)
    full_name: Name
    # Riders and admins are created by an admin or the seed script, never by self-registration.
    role: Literal["buyer", "seller"] = "buyer"
    business_name: BusinessName | None = None
    pan_vat_number: PanVatNumber | None = None

    @model_validator(mode="after")
    def _seller_fields_match_role(self) -> Self:
        has_business = self.business_name is not None or self.pan_vat_number is not None
        if self.role == "seller" and (self.business_name is None or self.pan_vat_number is None):
            raise ValueError("Sellers must provide business_name and pan_vat_number")
        if self.role == "buyer" and has_business:
            raise ValueError("business_name and pan_vat_number are only for sellers")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
