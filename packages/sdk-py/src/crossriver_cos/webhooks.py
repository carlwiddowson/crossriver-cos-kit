from __future__ import annotations

import hashlib
import hmac
import time
from dataclasses import dataclass

from .errors import CosWebhookSignatureError


@dataclass(slots=True)
class ParsedCosSignature:
    timestamp: int
    signatures: list[str]


def sign_webhook_payload(
    payload: str,
    secret: str,
    timestamp_seconds: int | None = None,
) -> str:
    """Create a Cross River COS cos-signature header: t=<ts>,v1=<hmac_sha256_hex>."""
    ts = int(time.time()) if timestamp_seconds is None else int(timestamp_seconds)
    signed_content = f"{ts}.{payload}".encode("utf-8")
    digest = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()
    return f"t={ts},v1={digest}"


def parse_cos_signature_header(header: str) -> ParsedCosSignature:
    if not header or not isinstance(header, str):
        raise CosWebhookSignatureError("Missing cos-signature header")

    timestamp: int | None = None
    signatures: list[str] = []

    for part in header.split(","):
        if "=" not in part:
            continue
        key, val = part.strip().split("=", 1)
        key = key.strip()
        val = val.strip()
        if key == "t":
            try:
                parsed = int(val)
                if parsed <= 0:
                    raise ValueError("non-positive timestamp")
                timestamp = parsed
            except ValueError as exc:
                raise CosWebhookSignatureError("Invalid timestamp in cos-signature header") from exc
        elif key == "v1" and val:
            signatures.append(val.lower())

    if timestamp is None or not signatures:
        raise CosWebhookSignatureError(
            "Malformed cos-signature header: expected t=<timestamp>,v1=<hex_signature>"
        )

    return ParsedCosSignature(timestamp=timestamp, signatures=signatures)


def verify_webhook_signature(
    *,
    payload: str,
    signature_header: str,
    secret: str,
    tolerance_seconds: int = 1200,
    now_seconds: int | None = None,
) -> bool:
    """Verify a COS webhook HMAC-SHA256 signature with timing-safe comparison & replay check."""
    if not secret:
        raise CosWebhookSignatureError("Webhook secret is required for verification")

    parsed = parse_cos_signature_header(signature_header)
    now_ts = int(time.time()) if now_seconds is None else int(now_seconds)

    if tolerance_seconds > 0 and abs(now_ts - parsed.timestamp) > tolerance_seconds:
        raise CosWebhookSignatureError(
            f"Webhook timestamp {parsed.timestamp} is outside the {tolerance_seconds}s tolerance window"
        )

    signed_content = f"{parsed.timestamp}.{payload}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), signed_content, hashlib.sha256).hexdigest()

    for candidate in parsed.signatures:
        if hmac.compare_digest(candidate, expected):
            return True

    raise CosWebhookSignatureError("Webhook HMAC-SHA256 signature mismatch")
