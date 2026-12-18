from __future__ import annotations

from typing import Literal

from ..config import CosClientConfig
from ..http import CosHttpClient
from ..models import PaginatedResponse, WebhookEvent, WebhookRegistration
from ..webhooks import sign_webhook_payload, verify_webhook_signature


class WebhooksResource:
    def __init__(self, http: CosHttpClient, config: CosClientConfig) -> None:
        self._http = http
        self._config = config

    def register(
        self,
        *,
        url: str,
        events: list[str],
        delivery_method: Literal["push", "poll"] = "push",
        idempotency_key: str | None = None,
    ) -> WebhookRegistration:
        data = self._http.request(
            "POST",
            "/v1/webhooks/registrations",
            json_body={"url": url, "events": events, "deliveryMethod": delivery_method},
            idempotency_key=idempotency_key,
            idempotent=True,
        )
        return WebhookRegistration.model_validate(data)

    def list_registrations(self) -> list[WebhookRegistration]:
        data = self._http.request("GET", "/v1/webhooks/registrations")
        return [WebhookRegistration.model_validate(item) for item in data.get("data", [])]

    def list_events(
        self,
        *,
        cursor: str | None = None,
        limit: int | None = None,
        event_type: str | None = None,
    ) -> PaginatedResponse[WebhookEvent]:
        data = self._http.request(
            "GET",
            "/v1/webhooks/events",
            params={"cursor": cursor, "limit": limit, "eventType": event_type},
        )
        return PaginatedResponse[WebhookEvent].model_validate(data)

    def replay_event(self, event_id: str, *, idempotency_key: str | None = None) -> WebhookEvent:
        data = self._http.request(
            "POST",
            f"/v1/webhooks/events/{event_id}/replay",
            idempotency_key=idempotency_key,
            idempotent=True,
        )
        return WebhookEvent.model_validate(data)

    def verify_signature(
        self,
        *,
        payload: str,
        signature_header: str,
        secret: str | None = None,
        tolerance_seconds: int = 1200,
        now_seconds: int | None = None,
    ) -> bool:
        return verify_webhook_signature(
            payload=payload,
            signature_header=signature_header,
            secret=secret if secret is not None else (self._config.webhook_secret or ""),
            tolerance_seconds=tolerance_seconds,
            now_seconds=now_seconds,
        )

    def sign_payload(
        self,
        payload: str,
        *,
        secret: str | None = None,
        timestamp_seconds: int | None = None,
    ) -> str:
        return sign_webhook_payload(
            payload,
            secret if secret is not None else (self._config.webhook_secret or ""),
            timestamp_seconds,
        )
