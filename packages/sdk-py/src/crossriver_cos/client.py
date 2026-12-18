from __future__ import annotations

import httpx

from .auth import OAuthTokenManager
from .config import CosClientConfig
from .http import CosHttpClient
from .resources import (
    AccountsResource,
    CardsResource,
    CustomersResource,
    PaymentsResource,
    SubledgersResource,
    WebhooksResource,
)


class CosClient:
    def __init__(
        self,
        config: CosClientConfig,
        *,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.config = config
        self._owns_http = http_client is None
        self._raw_http = http_client or httpx.Client(timeout=config.timeout_seconds)
        self.auth = OAuthTokenManager(config, self._raw_http)
        self.http = CosHttpClient(config, self._raw_http, self.auth)

        self.customers = CustomersResource(self.http)
        self.accounts = AccountsResource(self.http)
        self.subledgers = SubledgersResource(self.http)
        self.payments = PaymentsResource(self.http)
        self.cards = CardsResource(self.http)
        self.webhooks = WebhooksResource(self.http, config)

    def get_access_token(self, *, force_refresh: bool = False) -> str:
        return self.auth.get_access_token(force_refresh=force_refresh)

    def close(self) -> None:
        if self._owns_http:
            self._raw_http.close()

    def __enter__(self) -> "CosClient":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()
