from __future__ import annotations

from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field

PaymentRail = Literal["ACH", "SAME_DAY_ACH", "RTP", "FEDNOW", "WIRE", "STABLECOIN"]
PaymentStatus = Literal["pending", "processing", "settled", "failed", "canceled", "returned"]
KycStatus = Literal["pending", "in_review", "approved", "rejected"]

T = TypeVar("T")


def _to_camel(value: str) -> str:
    parts = value.split("_")
    return parts[0] + "".join(word.capitalize() for word in parts[1:])


class CosModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=_to_camel,
        populate_by_name=True,
        extra="ignore",
    )


class Customer(CosModel):
    id: str
    type: Literal["individual", "business"]
    legal_name: str
    email: str
    kyc_status: KycStatus
    tax_id_last4: str | None = None
    created_at: str
    metadata: dict[str, str] | None = None


class MasterAccount(CosModel):
    id: str
    master_account_number: str
    routing_number: str
    title: str
    account_type: Literal["FBO", "OPERATING", "SETTLEMENT"]
    currency: Literal["USD"] = "USD"
    balance_cents: int
    allocated_cents: int
    unallocated_cents: int
    status: Literal["open", "frozen", "closed"]
    updated_at: str


class MasterAccountOverview(CosModel):
    master_account: MasterAccount
    subledger_count: int
    reconciled: bool


class Subledger(CosModel):
    id: str
    master_account_number: str
    account_number: str
    routing_number: str
    title: str
    owner_name: str
    owner_role: Literal["seller", "creator", "merchant", "treasury"] = "seller"
    customer_id: str | None = None
    currency: Literal["USD"] = "USD"
    balance_cents: int
    available_balance_cents: int
    pending_cents: int
    status: Literal["open", "frozen", "closed"]
    created_at: str
    metadata: dict[str, str] | None = None


class LedgerEntry(CosModel):
    id: str
    subledger_id: str
    payment_id: str | None = None
    direction: Literal["credit", "debit"]
    amount_cents: int
    balance_after_cents: int
    description: str
    rail: PaymentRail | None = None
    created_at: str


class PaymentDestination(CosModel):
    recipient_name: str
    account_number: str | None = None
    routing_number: str | None = None
    wallet_address: str | None = None
    stablecoin_asset: Literal["USDC", "RLUSD", "PYUSD"] | None = None
    network: Literal["XRPL", "ETHEREUM", "BASE", "SOLANA"] | None = None


class Payment(CosModel):
    id: str
    idempotency_key: str
    source_subledger_id: str
    source_account_number: str
    master_account_number: str
    rail: PaymentRail
    network_platform: Literal["TCH", "FedNow", "Nacha", "Fedwire", "OnChain"] | None = None
    amount_cents: int = Field(gt=0)
    fee_cents: int = Field(ge=0)
    currency: Literal["USD"] = "USD"
    status: PaymentStatus
    destination: PaymentDestination
    remittance_data: str | None = None
    uetr: str | None = None
    estimated_settlement: str
    settled_at: str | None = None
    created_at: str


class Card(CosModel):
    id: str
    subledger_id: str
    customer_id: str | None = None
    cardholder_name: str
    last4: str
    brand: Literal["VISA", "MASTERCARD"]
    type: Literal["virtual", "physical"]
    status: Literal["active", "frozen", "closed"]
    spend_limit_cents: int
    spent_cents: int
    created_at: str


class WebhookRegistration(CosModel):
    id: str
    url: str
    events: list[str]
    delivery_method: Literal["push", "poll"] = "push"
    active: bool
    created_at: str


class WebhookEvent(CosModel):
    id: str
    delivery_id: str
    event_type: str
    resource_type: str
    resource_id: str
    timestamp: int
    signature: str
    raw_body: str
    data: dict[str, Any]
    verified: bool | None = None
    created_at: str


class PaginatedResponse(CosModel, Generic[T]):
    data: list[T]
    next_cursor: str | None = None
    has_more: bool = False
    total: int | None = None
