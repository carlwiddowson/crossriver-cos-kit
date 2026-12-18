import type { CosHttpClient } from "../http.js";
import type { MasterAccount, RequestOptions } from "../types.js";

export interface MasterAccountOverview {
  masterAccount: MasterAccount;
  subledgerCount: number;
  reconciled: boolean;
}

export class AccountsResource {
  constructor(private readonly http: CosHttpClient) {}

  async getMaster(options?: RequestOptions): Promise<MasterAccountOverview> {
    return this.http.request<MasterAccountOverview>({
      method: "GET",
      path: "/v1/accounts/master",
      options,
    });
  }

  async list(options?: RequestOptions): Promise<{ data: MasterAccount[] }> {
    return this.http.request<{ data: MasterAccount[] }>({
      method: "GET",
      path: "/v1/accounts",
      options,
    });
  }
}
