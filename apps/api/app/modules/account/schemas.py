from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints

from app.modules.auth.schemas import MobileNumber

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]


class ProfileUpdate(BaseModel):
    full_name: Name | None = None
    phone: MobileNumber | None = Field(default=None, description="Contact number, 98XXXXXXXX")
    clear_phone: bool = False


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class NotificationSetting(BaseModel):
    kind: str = Field(description='A message, e.g. "order_shipped"')
    outside_app: bool = Field(description="Also sent by email or SMS (always shown in the app)")


class NotificationSettings(BaseModel):
    items: list[NotificationSetting]
    sms_updates: bool = Field(
        default=True,
        description="Placed, shipped, delivered and refunded also go by SMS to the account's "
        "phone, besides email (N7)",
    )
    has_phone: bool = Field(default=False, description="The account has a phone number")


class NotificationSettingsUpdate(BaseModel):
    items: list[NotificationSetting] = Field(max_length=50)
    sms_updates: bool | None = Field(default=None, description="Leave out to keep as it is")


class DeleteAccount(BaseModel):
    password: str | None = Field(
        default=None, max_length=128, description="Needed when the account has a password"
    )
    confirm: Annotated[str, StringConstraints(strip_whitespace=True)] = Field(
        description='Must be the word "DELETE"'
    )


class AccountExport(BaseModel):
    exported_at: str
    profile: dict[str, Any]
    addresses: list[dict[str, Any]]
    orders: list[dict[str, Any]]
    reviews: list[dict[str, Any]]
    notifications: list[dict[str, Any]]
    wishlist: list[dict[str, Any]] = []
    questions: list[dict[str, Any]] = []
    chat_messages: list[dict[str, Any]] = []  # messages the user wrote (N14)
    complaints: list[dict[str, Any]] = []
