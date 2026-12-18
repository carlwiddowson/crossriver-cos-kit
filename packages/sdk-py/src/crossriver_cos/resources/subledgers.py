from __future__ import annotations

from typing import Iterator, Literal

from ..errors import CosValidationError
from ..http import CosHttpClient
from ..models import LedgerEntry, PaginatedResponse, Subledger


class SubledgersResource:
    def __init__(self, http: CosHttpClient) -> None:
        self._http = http

    def create(
        self,
        *,
        master_account_number: str,
        title: str,
        owner_name: str,
        owner_role: Literal["seller", "creator", "merchant", "treasury"] = "seller",
        customer_id: str | None = None,
        initial_funding_cents: int | None = None,
        metadata: dict[str, str] | None = None,
        idempotency_key: str | None = None,
    ) -> Subledger:
        if initial_funding_cents is not None and initial_funding_cents < 0:
            raise CosValidationError("initial_funding_cents must be >= 0")
        body = {
            "masterAccountNumber": master_account_number,
            "title": title,
            "ownerName": owner_name,
            "ownerRole": owner_role,
            **({"customerId": customer_id} if customer_id is not None else {}),
            **({"initialFundingCents": initial_funding_cents} if initial_funding_cents is not None else {}),
            **({"metadata": metadata} if metadata is not None else {}),
        }
        data = self._http.request("POST", "/v1/subledgers", json_body=body, idempotency_key=idempotency_key, idempotent=True)
        return Subledger.model_validate(data)

    def get(self, subledger_id: str) -> Subledger:
        data = self._http.request("GET", f"/v1/subledgers/{subledger_id}")
        return Subledger.model_validate(data)

    def list(
        self,
        *,
        cursor: str | None = None,
        limit: int | None = None,
        master_account_number: str | None = None,
    ) -> PaginatedResponse[Subledger]:
        data = self._http.request(
            "GET",
            "/v1/subledgers",
            params={"cursor": cursor, "limit": limit, "masterAccountNumber": master_account_number},
        )
        return PaginatedResponse[Subledger].model_validate(data)

    def iterate(self, *, limit: int | None = None, master_account_number: str | None = None) -> Iterator[Subledger]:
        return self._http.paginate(
            lambda c: self.list(cursor=c, limit=limit, master_account_number=master_account_number)
        )

    def get_ledger_entries(
        self, subledger_id: str, *, cursor: str | None = None, limit: int | None = None
    ) -> PaginatedResponse[LedgerEntry]:
        data = self._http.request(
            "GET", f"/v1/subledgers/{subledger_id}/entries", params={"cursor": cursor, "limit": limit}
        )
        return PaginatedResponse[LedgerEntry].model_validate(data)

    def fund(
        self,
        subledger_id: str,
        *,
        amount_cents: int,
        description: str = "Master FBO allocation",
        idempotency_key: str | None = None,
    ) -> Subledger:
        if amount_cents <= 0:
            raise CosValidationError("amount_cents must be positive")
        data = self._http.request(
            "POST",
            f"/v1/subledgers/{subledger_id}/fund",
            json_body={"amountCents": amount_cents, "description": description},
            idempotency_key=idempotency_key,
            idempotent=True,
        )
        return Subledger.model_validate(data)

    def close(self, subledger_id: str, *, idempotency_key: str | None = None) -> Subledger:
        data = self._http.request(
            "POST", f"/v1/subledgers/{subledger_id}/close", idempotency_key=idempotency_key, idempotent=True
        )
        return Subledger.model_validate(data)
