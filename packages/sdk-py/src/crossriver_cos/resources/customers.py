from __future__ import annotations

from typing import Iterator, Literal

from ..http import CosHttpClient
from ..models import Customer, PaginatedResponse


class CustomersResource:
    def __init__(self, http: CosHttpClient) -> None:
        self._http = http

    def create(
        self,
        *,
        type: Literal["individual", "business"],
        legal_name: str,
        email: str,
        tax_id_last4: str | None = None,
        metadata: dict[str, str] | None = None,
        idempotency_key: str | None = None,
    ) -> Customer:
        body = {
            "type": type,
            "legalName": legal_name,
            "email": email,
            **({"taxIdLast4": tax_id_last4} if tax_id_last4 is not None else {}),
            **({"metadata": metadata} if metadata is not None else {}),
        }
        data = self._http.request("POST", "/v1/customers", json_body=body, idempotency_key=idempotency_key, idempotent=True)
        return Customer.model_validate(data)

    def get(self, customer_id: str) -> Customer:
        data = self._http.request("GET", f"/v1/customers/{customer_id}")
        return Customer.model_validate(data)

    def list(self, *, cursor: str | None = None, limit: int | None = None) -> PaginatedResponse[Customer]:
        data = self._http.request("GET", "/v1/customers", params={"cursor": cursor, "limit": limit})
        return PaginatedResponse[Customer].model_validate(data)

    def iterate(self, *, limit: int | None = None) -> Iterator[Customer]:
        return self._http.paginate(lambda c: self.list(cursor=c, limit=limit))
