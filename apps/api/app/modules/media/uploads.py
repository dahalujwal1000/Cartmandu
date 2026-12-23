"""The body of a photo upload, for every route that takes one (ADR 0023): the photo itself."""

from typing import Annotated, Any

from fastapi import Depends, Request

from app.modules.media import service

# For `openapi_extra`: FastAPI cannot see a body that is read from the raw request.
PHOTO_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {t: {"schema": {"type": "string", "format": "binary"}} for t in service.TYPES},
    }
}


async def image_body(request: Request) -> tuple[bytes, str]:
    """The raw photo, at most 5 MB (checked before and while reading), and its declared type."""
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type not in service.TYPES:
        raise service.NotAnImageError()
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > service.MAX_BYTES:
        raise service.ImageTooLargeError()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > service.MAX_BYTES:
            raise service.ImageTooLargeError()
    return bytes(data), media_type


PhotoUpload = Annotated[tuple[bytes, str], Depends(image_body)]
