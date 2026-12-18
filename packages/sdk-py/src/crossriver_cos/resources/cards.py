from __future__ import annotations

from typing import Iterator, Literal

from ..errors import CosValidationError
from ..http import CosHttpClient
from ..models import Card, PaginatedResponse


class CardsResource:
    def __init__(self, http: CosHttpClient) -> None:
        self._http = http

    def create(
        self,
        *,
        subledger_id: str,
        cardholder_name: str,
        spend_limit_cents: int,
        brand: Literal["VISA", "MASTERCARD"] = "VISA",
        type: Literal["virtual", "physical"] = "virtual",
        customer_id: str | None = None,
        idempotency_key: str | None = None,
    ) -> Card:
        if spend_limit_cents <= 0:
            raise CosValidationError("spend_limit_cents must be positive")
        body = {
            "subledgerId": subledger_id,
            "cardholderName": cardholder_name,
            "spendLimitCents": spend_limit_cents,
            "brand": brand,
            "type": type,
            **({"customerId": customer_id} if customer_id is not None else {}),
        }
        data = self._http.request("POST", "/v1/cards", json_body=body, idempotency_key=idempotency_key, idempotent=True)
        return Card.model_validate(data)

    def get(self, card_id: str) -> Card:
        data = self._http.request("GET", f"/v1/cards/{card_id}")
        return Card.model_validate(data)

    def list(self, *, cursor: str | None = None, limit: int | None = None) -> PaginatedResponse[Card]:
        data = self._http.request("GET", "/v1/cards", params={"cursor": cursor, "limit": limit})
        return PaginatedResponse[Card].model_validate(data)

    def iterate(self, *, limit: int | None = None) -> Iterator[Card]:
        return self._http.paginate(lambda c: self.list(cursor=c, limit=limit))

    def freeze(self, card_id: str, *, idempotency_key: str | None = None) -> Card:
        data = self._http.request(
            "POST", f"/v1/cards/{card_id}/freeze", idempotency_key=idempotency_key, idempotent=True
        )
        return Card.model_validate(data)

    def unfreeze(self, card_id: str, *, idempotency_key: str | None = None) -> Card:
        data = self._http.request(
            "POST", f"/v1/cards/{card_id}/unfreeze", idempotency_key=idempotency_key, idempotent=True
        )
        return Card.model_validate(data)
