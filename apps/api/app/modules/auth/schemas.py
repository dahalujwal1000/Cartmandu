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


# "Keep me logged in": false gives cookies that end when the browser closes.
Remember = Annotated[bool, Field(description="Stay signed in after the browser closes")]


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    remember: Remember = True
    code: str | None = Field(
        default=None,
        max_length=20,
        description="Admins with two-step sign-in: the 6-digit app code or a recovery code",
    )


class TwoFactorStatus(BaseModel):
    enabled: bool
    recovery_codes_left: int


class TwoFactorSetupOut(BaseModel):
    secret: str = Field(description="Base32; type it into the authenticator app")
    otpauth_uri: str = Field(description="otpauth:// link that adds the account in one step")


class TwoFactorCode(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class TwoFactorDisable(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    code: str = Field(min_length=6, max_length=20)


class RecoveryCodesOut(BaseModel):
    codes: list[str] = Field(description="Shown once; each works one time")


class GoogleSignInRequest(BaseModel):
    """The ID token from Google Identity Services. A new seller also sends business details;
    an existing account just signs in, whatever role is asked for (ADR 0012)."""

    credential: str = Field(min_length=20, max_length=4096)
    role: Literal["buyer", "seller"] = "buyer"
    remember: Remember = True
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


class GoogleConfig(BaseModel):
    client_id: str | None = Field(description="Null when sign-in with Google is not set up")
    android: bool = Field(description="Whether the Android app may offer it as well (ADR 0051)")


# Nepali mobile numbers: 10 digits starting with 9, without +977 (ADR 0013).
MobileNumber = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^9\d{9}$")]


class LoginCodeRequest(BaseModel):
    phone: MobileNumber


class LoginCodeSent(BaseModel):
    resend_after: int = Field(description="Seconds before another code may be asked for")


class LoginCodeVerify(BaseModel):
    phone: MobileNumber
    code: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]
    # Needed only when the number has no account yet (the API answers 422 name_required).
    full_name: Name | None = None
    remember: Remember = True


class PasswordForgotRequest(BaseModel):
    email: EmailStr


class PasswordResetRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(min_length=8, max_length=128)
