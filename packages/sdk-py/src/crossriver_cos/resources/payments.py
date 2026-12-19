from __future__ import annotations

import re
from typing import Iterator

from ..errors import CosValidationError
from ..http import CosHttpClient
from ..models import (
    FEDNOW_MAX_AMOUNT_CENTS,
    CrossBorderCorridor,
    CrossBorderSettlement,
    FedNowFundingMode,
    PaginatedResponse,
    Payment,
    PaymentDestination,
    PaymentRail,
)

_XRPL_ADDRESS_RE = re.compile(r"^r[1-9A-HJ-NP-Za-km-z]{24,34}$")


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

    def create_cross_border_settlement(
        self,
        *,
        source_subledger_id: str,
        corridor: CrossBorderCorridor,
        amount_cents: int,
        recipient_name: str,
        destination_address: str,
        funding_mode: FedNowFundingMode = "PACS_008",
        sender_bank_name: str | None = None,
        sender_routing_number: str | None = None,
        destination_tag: int | None = None,
        issuer: str | None = None,
        escrow_enabled: bool = False,
        escrow_condition: str | None = None,
        remittance_data: str | None = None,
        idempotency_key: str | None = None,
    ) -> CrossBorderSettlement:
        if not isinstance(amount_cents, int) or amount_cents <= 0:
            raise CosValidationError("amount_cents must be a positive integer")
        if amount_cents > FEDNOW_MAX_AMOUNT_CENTS:
            raise CosValidationError("amount_cents exceeds FedNow $10,000,000 network limit")
        if not _XRPL_ADDRESS_RE.match(destination_address):
            raise CosValidationError("destination_address must be a valid XRPL r-address")
        if destination_tag is not None and (not isinstance(destination_tag, int) or destination_tag < 0):
            raise CosValidationError("destination_tag must be a non-negative integer")

        body: dict[str, object] = {
            "sourceSubledgerId": source_subledger_id,
            "corridor": corridor,
            "fundingMode": funding_mode,
            "amountCents": amount_cents,
            "recipientName": recipient_name,
            "destinationAddress": destination_address,
            "escrowEnabled": escrow_enabled,
        }
        if sender_bank_name is not None:
            body["senderBankName"] = sender_bank_name
        if sender_routing_number is not None:
            body["senderRoutingNumber"] = sender_routing_number
        if destination_tag is not None:
            body["destinationTag"] = destination_tag
        if issuer is not None:
            body["issuer"] = issuer
        if escrow_condition is not None:
            body["escrowCondition"] = escrow_condition
        if remittance_data is not None:
            body["remittanceData"] = remittance_data
        if idempotency_key is not None:
            body["idempotencyKey"] = idempotency_key

        data = self._http.request(
            "POST",
            "/v1/payments/cross-border",
            json_body=body,
            idempotency_key=idempotency_key,
            idempotent=True,
        )
        return CrossBorderSettlement.model_validate(data)

    def get_cross_border_settlement(self, settlement_id: str) -> CrossBorderSettlement:
        data = self._http.request("GET", f"/v1/payments/cross-border/{settlement_id}")
        return CrossBorderSettlement.model_validate(data)

    def list_cross_border_settlements(
        self,
        *,
        cursor: str | None = None,
        limit: int | None = None,
        corridor: CrossBorderCorridor | None = None,
        subledger_id: str | None = None,
    ) -> PaginatedResponse[CrossBorderSettlement]:
        data = self._http.request(
            "GET",
            "/v1/payments/cross-border",
            params={
                "cursor": cursor,
                "limit": limit,
                "corridor": corridor,
                "subledgerId": subledger_id,
            },
        )
        return PaginatedResponse[CrossBorderSettlement].model_validate(data)
