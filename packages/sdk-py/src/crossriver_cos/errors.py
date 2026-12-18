from __future__ import annotations

from typing import Any


class CosError(Exception):
    """Base exception for Cross River COS SDK errors."""


class CosApiError(CosError):
    def __init__(
        self,
        message: str,
        *,
        status: int,
        code: str | None = None,
        request_id: str | None = None,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.request_id = request_id
        self.details = details


class CosAuthError(CosError):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class CosWebhookSignatureError(CosError):
    """Raised when a COS webhook HMAC-SHA256 signature or timestamp is invalid."""


class CosValidationError(CosError):
    """Raised when input fails client-side validation."""
