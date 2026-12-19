from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

from crossriver_cos import (
    CosApiError,
    CosClient,
    CosClientConfig,
    CosValidationError,
    CosWebhookSignatureError,
    OAuthTokenManager,
    RetryConfig,
    sign_webhook_payload,
    verify_webhook_signature,
)


def make_client(handler, **kwargs) -> CosClient:
    transport = httpx.MockTransport(handler)
    raw = httpx.Client(transport=transport)
    cfg = CosClientConfig(
        client_id="cid_test",
        client_secret="csec_test",
        environment="simulator",
        webhook_secret="whsec_py_test",
        retry=RetryConfig(max_retries=3, base_delay_seconds=0.005, max_delay_seconds=0.02),
        **kwargs,
    )
    return CosClient(cfg, http_client=raw)


def test_oauth_caching_deduplication_and_early_refresh() -> None:
    now = [1_000.0]
    token_calls = [0]

    def handler(request: httpx.Request) -> httpx.Response:
        token_calls[0] += 1
        return httpx.Response(
            200,
            json={"access_token": f"tok_{token_calls[0]}", "token_type": "Bearer", "expires_in": 120},
        )

    raw = httpx.Client(transport=httpx.MockTransport(handler))
    cfg = CosClientConfig(
        client_id="cid",
        client_secret="csec",
        token_refresh_buffer_seconds=30,
    )
    mgr = OAuthTokenManager(cfg, raw, now_fn=lambda: now[0])

    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(lambda _: mgr.get_access_token(), range(5)))

    assert token_calls[0] == 1
    assert results == ["tok_1"] * 5

    now[0] += 80.0
    assert mgr.get_access_token() == "tok_1"
    assert token_calls[0] == 1

    now[0] += 15.0
    assert mgr.get_access_token() == "tok_2"
    assert token_calls[0] == 2


def test_retries_429_and_503_and_does_not_retry_400() -> None:
    attempts = [0]
    bad_calls = [0]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/connect/token"):
            return httpx.Response(200, json={"access_token": "tok_retry", "expires_in": 3600})
        if request.url.path.endswith("/v1/accounts/master"):
            attempts[0] += 1
            if attempts[0] == 1:
                return httpx.Response(429, headers={"retry-after": "0"}, json={"message": "rate limited"})
            if attempts[0] == 2:
                return httpx.Response(503, json={"message": "unavailable"})
            return httpx.Response(
                200,
                json={
                    "masterAccount": {
                        "id": "ma_1",
                        "masterAccountNumber": "8900000001",
                        "routingNumber": "021214891",
                        "title": "Master FBO",
                        "accountType": "FBO",
                        "currency": "USD",
                        "balanceCents": 1000000,
                        "allocatedCents": 600000,
                        "unallocatedCents": 400000,
                        "status": "open",
                        "updatedAt": "2026-12-17T00:00:00Z",
                    },
                    "subledgerCount": 2,
                    "reconciled": True,
                },
            )
        bad_calls[0] += 1
        return httpx.Response(400, json={"message": "invalid customer", "code": "INVALID_ID"})

    cos = make_client(handler)
    overview = cos.accounts.get_master()
    assert attempts[0] == 3
    assert overview.master_account.master_account_number == "8900000001"
    assert overview.reconciled is True

    with pytest.raises(CosApiError) as exc_info:
        cos.customers.get("bad_id")
    assert exc_info.value.status == 400
    assert bad_calls[0] == 1


def test_idempotency_key_and_401_auto_refresh() -> None:
    seen_keys: list[str | None] = []
    token_calls = [0]
    payment_calls = [0]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/connect/token"):
            token_calls[0] += 1
            return httpx.Response(200, json={"access_token": f"tok_{token_calls[0]}", "expires_in": 3600})
        payment_calls[0] += 1
        if payment_calls[0] == 1:
            return httpx.Response(401, json={"message": "expired"})
        seen_keys.append(request.headers.get("Idempotency-Key"))
        return httpx.Response(
            200,
            json={
                "id": "pay_1",
                "idempotencyKey": request.headers.get("Idempotency-Key", ""),
                "sourceSubledgerId": "sub_1",
                "sourceAccountNumber": "8900001001",
                "masterAccountNumber": "8900000001",
                "rail": "RTP",
                "networkPlatform": "TCH",
                "amountCents": 15000,
                "feeCents": 25,
                "currency": "USD",
                "status": "settled",
                "destination": {"recipientName": "Nova Studio"},
                "estimatedSettlement": "Instant (< 5s)",
                "createdAt": "2026-12-17T00:00:00Z",
            },
        )

    cos = make_client(handler)
    p1 = cos.payments.create(
        source_subledger_id="sub_1",
        rail="RTP",
        amount_cents=15000,
        destination={"recipient_name": "Nova Studio"},
    )
    assert p1.rail == "RTP"
    assert token_calls[0] == 2
    assert seen_keys[0] is not None
    assert re.match(r"^[0-9a-f-]{36}$", seen_keys[0])

    cos.payments.create(
        source_subledger_id="sub_1",
        rail="FEDNOW",
        amount_cents=25000,
        destination={"recipient_name": "Nova Studio"},
        idempotency_key="py-idem-42",
    )
    assert seen_keys[1] == "py-idem-42"


def test_cursor_pagination_iterator() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/connect/token"):
            return httpx.Response(200, json={"access_token": "tok_p", "expires_in": 3600})
        cursor = request.url.params.get("cursor")
        base_sub = {
            "masterAccountNumber": "8900000001",
            "routingNumber": "021214891",
            "currency": "USD",
            "balanceCents": 1000,
            "availableBalanceCents": 1000,
            "pendingCents": 0,
            "status": "open",
            "createdAt": "2026-12-17T00:00:00Z",
        }
        if not cursor:
            return httpx.Response(
                200,
                json={
                    "data": [
                        {**base_sub, "id": "sub_1", "accountNumber": "8900001001", "title": "A", "ownerName": "A"},
                        {**base_sub, "id": "sub_2", "accountNumber": "8900001002", "title": "B", "ownerName": "B"},
                    ],
                    "nextCursor": "cur_2",
                    "hasMore": True,
                },
            )
        return httpx.Response(
            200,
            json={
                "data": [
                    {**base_sub, "id": "sub_3", "accountNumber": "8900001003", "title": "C", "ownerName": "C"},
                ],
                "nextCursor": None,
                "hasMore": False,
            },
        )

    cos = make_client(handler)
    ids = [s.id for s in cos.subledgers.iterate(limit=2)]
    assert ids == ["sub_1", "sub_2", "sub_3"]


def test_webhook_hmac_verification_and_replay_protection() -> None:
    secret = "whsec_crb_demo_secret"
    payload = json.dumps({"id": "evt_1", "eventType": "InstantPayment.FedNow.Settled"})
    now = 1_766_000_000
    sig = sign_webhook_payload(payload, secret, timestamp_seconds=now)

    assert verify_webhook_signature(
        payload=payload, signature_header=sig, secret=secret, now_seconds=now + 45
    ) is True

    with pytest.raises(CosWebhookSignatureError):
        verify_webhook_signature(payload=payload + "x", signature_header=sig, secret=secret, now_seconds=now)

    with pytest.raises(CosWebhookSignatureError):
        verify_webhook_signature(payload=payload, signature_header=sig, secret="wrong", now_seconds=now)

    with pytest.raises(CosWebhookSignatureError):
        verify_webhook_signature(
            payload=payload, signature_header=sig, secret=secret, tolerance_seconds=60, now_seconds=now + 120
        )

    with pytest.raises(CosWebhookSignatureError):
        verify_webhook_signature(payload=payload, signature_header="bad-header", secret=secret, now_seconds=now)


def test_resources_and_validation() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/connect/token"):
            return httpx.Response(200, json={"access_token": "tok_r", "expires_in": 3600})
        if request.url.path.endswith("/v1/customers"):
            return httpx.Response(
                200,
                json={
                    "id": "cust_1",
                    "type": "business",
                    "legalName": "Vertex Goods LLC",
                    "email": "finance@vertex.example",
                    "kycStatus": "approved",
                    "createdAt": "2026-12-17T00:00:00Z",
                },
            )
        if request.url.path.endswith("/v1/subledgers"):
            return httpx.Response(
                200,
                json={
                    "id": "sub_7",
                    "masterAccountNumber": "8900000001",
                    "accountNumber": "8900001007",
                    "routingNumber": "021214891",
                    "title": "Vertex Seller Wallet",
                    "ownerName": "Vertex Goods LLC",
                    "ownerRole": "seller",
                    "currency": "USD",
                    "balanceCents": 80000,
                    "availableBalanceCents": 80000,
                    "pendingCents": 0,
                    "status": "open",
                    "createdAt": "2026-12-17T00:00:00Z",
                },
            )
        if request.url.path.endswith("/v1/cards"):
            return httpx.Response(
                200,
                json={
                    "id": "card_1",
                    "subledgerId": "sub_7",
                    "cardholderName": "Alex Rivera",
                    "last4": "8819",
                    "brand": "VISA",
                    "type": "virtual",
                    "status": "active",
                    "spendLimitCents": 250000,
                    "spentCents": 0,
                    "createdAt": "2026-12-17T00:00:00Z",
                },
            )
        if request.url.path.endswith("/v1/webhooks/registrations"):
            return httpx.Response(
                200,
                json={
                    "id": "wh_1",
                    "url": "https://example.com/webhooks/cos",
                    "events": ["Core.SubAccount.Opened"],
                    "deliveryMethod": "push",
                    "active": True,
                    "createdAt": "2026-12-17T00:00:00Z",
                },
            )
        return httpx.Response(200, json={"data": [], "hasMore": False})

    cos = make_client(handler)
    cust = cos.customers.create(type="business", legal_name="Vertex Goods LLC", email="finance@vertex.example")
    assert cust.legal_name == "Vertex Goods LLC"

    sub = cos.subledgers.create(
        master_account_number="8900000001",
        title="Vertex Seller Wallet",
        owner_name="Vertex Goods LLC",
        initial_funding_cents=80000,
    )
    assert sub.account_number == "8900001007"

    card = cos.cards.create(subledger_id="sub_7", cardholder_name="Alex Rivera", spend_limit_cents=250000)
    assert card.last4 == "8819"

    reg = cos.webhooks.register(url="https://example.com/webhooks/cos", events=["Core.SubAccount.Opened"])
    assert reg.active is True

    sig = cos.webhooks.sign_payload('{"ok":true}')
    assert cos.webhooks.verify_signature(payload='{"ok":true}', signature_header=sig) is True

    with pytest.raises(CosValidationError):
        cos.payments.create(
            source_subledger_id="sub_7",
            rail="RTP",
            amount_cents=0,
            destination={"recipient_name": "Invalid"},
        )


def test_fednow_xrpl_cross_border_settlement_and_validation() -> None:
    sample_settlement = {
        "id": "cbs_fn_xrpl_py01",
        "receiptId": "rcpt_fn_xrpl_py01",
        "corridor": "US_UK",
        "idempotencyKey": "idem_py_cbs_01",
        "sourceSubledgerId": "sub_apex_02",
        "masterAccountNumber": "8900000001",
        "amountCents": 25000000,
        "feeCents": 5,
        "currency": "USD",
        "remittanceData": "London commodity escrow release",
        "leg1FedNow": {
            "rail": "FEDNOW",
            "messageType": "pain.013",
            "fundingMode": "PAIN_013_RFP",
            "uetr": "b29a4f88-1122-4c3d-9e8f-1234567890ab",
            "fednowMessageId": "FN20261219021214891000002",
            "rfpId": "rfp_88201",
            "senderBankName": "Cross River Bank (COS FBO)",
            "senderRoutingNumber": "021214891",
            "subledgerId": "sub_apex_02",
            "subledgerAccountNumber": "8900001002",
            "amountCents": 25000000,
            "networkFeeUsd": "0.055",
            "status": "settled",
            "settledAt": "2026-12-19T12:05:01Z",
        },
        "leg2Xrpl": {
            "rail": "XRPL_RLUSD",
            "network": "XRPL",
            "currency": "RLUSD",
            "issuer": "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
            "destinationAddress": "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
            "destinationTag": 44012,
            "recipientName": "Thames Metals Clearing Ltd",
            "amountRlusd": "250000.00",
            "xrplTxHash": "F0E1D2C3B4A5968778695A4B3C2D1E0FF0E1D2C3B4A5968778695A4B3C2D1E0F",
            "ledgerIndex": 94821512,
            "networkFeeDrops": "10",
            "escrowEnabled": True,
            "escrowCondition": "A0258020E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855810100",
            "escrowSequence": 40192,
            "status": "escrowed",
            "settledAt": "2026-12-19T12:05:04Z",
        },
        "uetr": "b29a4f88-1122-4c3d-9e8f-1234567890ab",
        "xrplTxHash": "F0E1D2C3B4A5968778695A4B3C2D1E0FF0E1D2C3B4A5968778695A4B3C2D1E0F",
        "ledgerIndex": 94821512,
        "receiptHash": "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8",
        "totalSettlementMs": 4120,
        "status": "leg2_escrowed",
        "createdAt": "2026-12-19T12:05:00Z",
        "settledAt": "2026-12-19T12:05:04Z",
    }

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/connect/token"):
            return httpx.Response(200, json={"access_token": "tok_py_cbs", "expires_in": 3600})
        if request.url.path.endswith("/v1/payments/cross-border") and request.method == "POST":
            return httpx.Response(201, json=sample_settlement)
        if request.url.path.endswith("/v1/payments/cross-border") and request.method == "GET":
            return httpx.Response(200, json={"data": [sample_settlement], "hasMore": False, "total": 1})
        return httpx.Response(200, json={"data": [], "hasMore": False})

    cos = make_client(handler)
    created = cos.payments.create_cross_border_settlement(
        source_subledger_id="sub_apex_02",
        corridor="US_UK",
        funding_mode="PAIN_013_RFP",
        amount_cents=25000000,
        recipient_name="Thames Metals Clearing Ltd",
        destination_address="rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
        destination_tag=44012,
        escrow_enabled=True,
        remittance_data="London commodity escrow release",
        idempotency_key="idem_py_cbs_01",
    )
    assert created.receipt_id == "rcpt_fn_xrpl_py01"
    assert created.leg1_fed_now.rfp_id == "rfp_88201"
    assert created.leg2_xrpl.escrow_enabled is True
    assert created.leg2_xrpl.network_fee_drops == "10"

    listed = cos.payments.list_cross_border_settlements(corridor="US_UK")
    assert len(listed.data) == 1
    assert listed.data[0].xrpl_tx_hash == sample_settlement["xrplTxHash"]

    # Exceeds FedNow $10,000,000 network limit
    with pytest.raises(CosValidationError):
        cos.payments.create_cross_border_settlement(
            source_subledger_id="sub_apex_02",
            corridor="US_UK",
            amount_cents=1_000_000_001,
            recipient_name="Over Limit Ltd",
            destination_address="rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
        )

    # Invalid XRPL r-address
    with pytest.raises(CosValidationError):
        cos.payments.create_cross_border_settlement(
            source_subledger_id="sub_apex_02",
            corridor="US_EU",
            amount_cents=10000,
            recipient_name="Invalid Wallet",
            destination_address="0xdeadbeef",
        )
