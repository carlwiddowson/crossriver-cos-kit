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

FEDNOW_MAX_AMOUNT_CENTS = 1_000_000_000  # $10,000,000.00 FedNow network limit
XRPL_RLUSD_ISSUER = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"

CrossBorderCorridor = Literal["US_SG", "US_UK", "US_EU", "US_MX"]
FedNowFundingMode = Literal["PACS_008", "PAIN_013_RFP"]
CrossBorderSettlementStatus = Literal[
    "pending_leg1", "leg1_settled", "leg2_escrowed", "settled", "failed"
]


class FedNowLeg(CosModel):
    rail: Literal["FEDNOW"] = "FEDNOW"
    message_type: Literal["pacs.008", "pain.013"]
    funding_mode: FedNowFundingMode
    uetr: str
    fednow_message_id: str
    rfp_id: str | None = None
    sender_bank_name: str
    sender_routing_number: str
    subledger_id: str
    subledger_account_number: str
    amount_cents: int = Field(gt=0, le=FEDNOW_MAX_AMOUNT_CENTS)
    network_fee_usd: str
    status: Literal["settled", "pending", "failed"]
    settled_at: str


class XrplRlusdLeg(CosModel):
    rail: Literal["XRPL_RLUSD"] = "XRPL_RLUSD"
    network: Literal["XRPL"] = "XRPL"
    currency: Literal["RLUSD"] = "RLUSD"
    issuer: str
    destination_address: str
    destination_tag: int | None = None
    recipient_name: str
    amount_rlusd: str
    xrpl_tx_hash: str
    ledger_index: int = Field(gt=0)
    network_fee_drops: str
    escrow_enabled: bool = False
    escrow_condition: str | None = None
    escrow_sequence: int | None = None
    status: Literal["settled", "escrowed", "pending", "failed"]
    settled_at: str


class CrossBorderSettlement(CosModel):
    id: str
    receipt_id: str
    corridor: CrossBorderCorridor
    idempotency_key: str
    source_subledger_id: str
    master_account_number: str
    amount_cents: int = Field(gt=0, le=FEDNOW_MAX_AMOUNT_CENTS)
    fee_cents: int = Field(ge=0)
    currency: Literal["USD"] = "USD"
    remittance_data: str | None = None
    leg1_fed_now: FedNowLeg = Field(alias="leg1FedNow")
    leg2_xrpl: XrplRlusdLeg = Field(alias="leg2Xrpl")
    uetr: str
    xrpl_tx_hash: str
    ledger_index: int = Field(gt=0)
    receipt_hash: str
    total_settlement_ms: int = Field(gt=0)
    status: CrossBorderSettlementStatus
    created_at: str
    settled_at: str | None = None
