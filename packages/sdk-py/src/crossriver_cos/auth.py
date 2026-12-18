from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Callable

import httpx

from .config import CosClientConfig
from .errors import CosAuthError


@dataclass(slots=True)
class OAuthToken:
    access_token: str
    token_type: str
    expires_at: float
    scope: str | None = None


class OAuthTokenManager:
    """Thread-safe OAuth 2.0 client_credentials token manager with early refresh."""

    def __init__(
        self,
        config: CosClientConfig,
        http_client: httpx.Client,
        now_fn: Callable[[], float] = time.time,
    ) -> None:
        self._config = config
        self._http = http_client
        self._now = now_fn
        self._lock = threading.Lock()
        self._cached: OAuthToken | None = None

    def get_access_token(self, *, force_refresh: bool = False) -> str:
        buffer_s = self._config.token_refresh_buffer_seconds
        token = self._cached
        if not force_refresh and token is not None and (self._now() + buffer_s) < token.expires_at:
            return token.access_token

        with self._lock:
            token = self._cached
            if not force_refresh and token is not None and (self._now() + buffer_s) < token.expires_at:
                return token.access_token
            self._cached = self._fetch_new_token()
            return self._cached.access_token

    def invalidate(self) -> None:
        with self._lock:
            self._cached = None

    def _fetch_new_token(self) -> OAuthToken:
        response = self._http.post(
            self._config.resolved_auth_url,
            data={
                "grant_type": "client_credentials",
                "client_id": self._config.client_id,
                "client_secret": self._config.client_secret,
                "scope": self._config.scope,
            },
            headers={"Accept": "application/json"},
        )
        if response.status_code >= 400:
            raise CosAuthError(
                f"Failed to obtain COS OAuth token (HTTP {response.status_code}): {response.text}",
                status=response.status_code,
            )

        data = response.json()
        access_token = data.get("access_token")
        expires_in = data.get("expires_in")
        if not access_token or not isinstance(expires_in, (int, float)):
            raise CosAuthError("Invalid OAuth token payload returned by COS auth server")

        return OAuthToken(
            access_token=access_token,
            token_type=data.get("token_type", "Bearer"),
            expires_at=self._now() + float(expires_in),
            scope=data.get("scope"),
        )
