from __future__ import annotations

from ..http import CosHttpClient
from ..models import MasterAccount, MasterAccountOverview


class AccountsResource:
    def __init__(self, http: CosHttpClient) -> None:
        self._http = http

    def get_master(self) -> MasterAccountOverview:
        data = self._http.request("GET", "/v1/accounts/master")
        return MasterAccountOverview.model_validate(data)

    def list(self) -> list[MasterAccount]:
        data = self._http.request("GET", "/v1/accounts")
        return [MasterAccount.model_validate(item) for item in data.get("data", [])]
