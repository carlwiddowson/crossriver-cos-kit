from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

CosEnvironment = Literal["simulator", "sandbox", "production"]

ENVIRONMENT_ENDPOINTS: dict[CosEnvironment, dict[str, str]] = {
    "simulator": {
        "api_base_url": "http://localhost:3000/api/cos",
        "auth_url": "http://localhost:3000/api/cos/connect/token",
    },
    "sandbox": {
        "api_base_url": "https://sandbox.crossriver.com/api",
        "auth_url": "https://auth.sandbox.crossriver.com/connect/token",
    },
    "production": {
        "api_base_url": "https://api.crossriver.com/api",
        "auth_url": "https://auth.crossriver.com/connect/token",
    },
}


@dataclass(slots=True)
class RetryConfig:
    max_retries: int = 3
    base_delay_seconds: float = 0.2
    max_delay_seconds: float = 5.0


@dataclass(slots=True)
class CosClientConfig:
    client_id: str
    client_secret: str
    environment: CosEnvironment = "simulator"
    partner_id: str | None = None
    scope: str = "cos.accounts cos.payments cos.customers cos.cards cos.webhooks"
    api_base_url: str | None = None
    auth_url: str | None = None
    webhook_secret: str | None = None
    timeout_seconds: float = 30.0
    token_refresh_buffer_seconds: int = 60
    retry: RetryConfig = field(default_factory=RetryConfig)

    @property
    def resolved_api_base_url(self) -> str:
        url = self.api_base_url or ENVIRONMENT_ENDPOINTS[self.environment]["api_base_url"]
        return url.rstrip("/")

    @property
    def resolved_auth_url(self) -> str:
        return self.auth_url or ENVIRONMENT_ENDPOINTS[self.environment]["auth_url"]
