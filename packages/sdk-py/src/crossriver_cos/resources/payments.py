from __future__ import annotations

from typing import Iterator

from ..errors import CosValidationError
from ..http import CosHttpClient
from ..models import PaginatedResponse, Payment, PaymentDestination, PaymentRail


class PaymentsResource:
    def __init__(self, http: CosHttpClient) -> None:
        self._http = http

    def create(
        self,
        *,
        source_subledger_id: str,
        rail: PaymentRail,
        amount_cents: int,
        destination: PaymentDestination | dict[str, object],
        remittance_data: str | None = None,
        idempotency_key: str | None = None,
    ) -> Payment:
        if not isinstance(amount_cents, int) or amount_cents <= 0:
            raise CosValidationError("amount_cents must be a positive integer")
        dest_model = (
            destination
            if isinstance(destination, PaymentDestination)
            else PaymentDestination.model_validate(destination)
        )
        body = {
            "sourceSubledgerId": source_subledger_id,
            "rail": rail,
            "amountCents": amount_cents,
            "destination": dest_model.model_dump(by_alias=True, exclude_none=True),
            **({"remittanceData": remittance_data} if remittance_data is not None else {}),
            **({"idempotencyKey": idempotency_key} if idempotency_key is not None else {}),
        }
        data = self._http.request("POST", "/v1/payments", json_body=body, idempotency_key=idempotency_key, idempotent=True)
        return Payment.model_validate(data)

    def get(self, payment_id: str) -> Payment:
        data = self._http.request("GET", f"/v1/payments/{payment_id}")
        return Payment.model_validate(data)

    def list(
        self,
        *,
        cursor: str | None = None,
        limit: int | None = None,
        rail: PaymentRail | None = None,
        subledger_id: str | None = None,
    ) -> PaginatedResponse[Payment]:
        data = self._http.request(
            "GET",
            "/v1/payments",
            params={"cursor": cursor, "limit": limit, "rail": rail, "subledgerId": subledger_id},
        )
        return PaginatedResponse[Payment].model_validate(data)

    def iterate(
        self,
        *,
        limit: int | None = None,
        rail: PaymentRail | None = None,
        subledger_id: str | None = None,
    ) -> Iterator[Payment]:
        return self._http.paginate(
            lambda c: self.list(cursor=c, limit=limit, rail=rail, subledger_id=subledger_id)
        )

    def cancel(self, payment_id: str, *, idempotency_key: str | None = None) -> Payment:
        data = self._http.request(
            "POST", f"/v1/payments/{payment_id}/cancel", idempotency_key=idempotency_key, idempotent=True
        )
        return Payment.model_validate(data)
