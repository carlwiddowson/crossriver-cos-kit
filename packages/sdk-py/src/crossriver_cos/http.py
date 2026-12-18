from __future__ import annotations

import random
import time
import uuid
from typing import Any, Callable, Iterator, TypeVar

import httpx

from .auth import OAuthTokenManager
from .config import CosClientConfig
from .errors import CosApiError
from .models import PaginatedResponse

RETRYABLE_STATUSES = {429, 500, 502, 503, 504}
T = TypeVar("T")


class CosHttpClient:
    def __init__(
        self,
        config: CosClientConfig,
        http_client: httpx.Client,
        auth: OAuthTokenManager,
    ) -> None:
        self._config = config
        self._http = http_client
        self._auth = auth

    def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
        idempotent: bool = False,
        headers: dict[str, str] | None = None,
    ) -> Any:
        url = f"{self._config.resolved_api_base_url}/{path.lstrip('/')}"
        clean_params = {k: v for k, v in (params or {}).items() if v is not None}
        idem_key = idempotency_key or (str(uuid.uuid4()) if (idempotent or method.upper() == "POST") else None)

        max_retries = self._config.retry.max_retries
        refreshed_on_401 = False

        for attempt in range(max_retries + 1):
            token = self._auth.get_access_token()
            req_headers: dict[str, str] = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            }
            if self._config.partner_id:
                req_headers["X-CRB-Partner-Id"] = self._config.partner_id
            if idem_key:
                req_headers["Idempotency-Key"] = idem_key
            if headers:
                req_headers.update(headers)

            try:
                res = self._http.request(
                    method.upper(),
                    url,
                    params=clean_params or None,
                    json=json_body,
                    headers=req_headers,
                )
            except httpx.HTTPError:
                if attempt < max_retries:
                    time.sleep(self._compute_backoff(attempt))
                    continue
                raise

            if res.status_code == 401 and not refreshed_on_401:
                refreshed_on_401 = True
                self._auth.invalidate()
                self._auth.get_access_token(force_refresh=True)
                continue

            if res.is_success:
                if res.status_code == 204 or not res.content:
                    return None
                return res.json()

            try:
                err_payload = res.json()
            except ValueError:
                err_payload = None

            api_err = CosApiError(
                (err_payload or {}).get("message", f"COS API request failed with HTTP {res.status_code}"),
                status=res.status_code,
                code=(err_payload or {}).get("code"),
                request_id=res.headers.get("x-request-id"),
                details=err_payload,
            )

            if res.status_code in RETRYABLE_STATUSES and attempt < max_retries:
                retry_after = res.headers.get("retry-after")
                delay = self._compute_backoff(attempt)
                if retry_after is not None:
                    try:
                        delay = min(float(retry_after), self._config.retry.max_delay_seconds)
                    except ValueError:
                        pass
                time.sleep(delay)
                continue

            raise api_err

        raise CosApiError("Exhausted retry attempts", status=503)

    def paginate(
        self,
        fetcher: Callable[[str | None], PaginatedResponse[T]],
        cursor: str | None = None,
    ) -> Iterator[T]:
        current = cursor
        while True:
            page = fetcher(current)
            yield from page.data
            if not page.has_more or not page.next_cursor:
                break
            current = page.next_cursor

    def _compute_backoff(self, attempt: int) -> float:
        base = self._config.retry.base_delay_seconds
        cap = self._config.retry.max_delay_seconds
        exp = min(cap, base * (2**attempt))
        return exp + random.uniform(0, exp * 0.35)
