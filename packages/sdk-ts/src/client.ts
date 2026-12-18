import { OAuthTokenManager } from "./auth.js";
import { resolveConfig, type CosClientConfig, type ResolvedCosConfig } from "./config.js";
import { CosHttpClient } from "./http.js";
import { AccountsResource } from "./resources/accounts.js";
import { CardsResource } from "./resources/cards.js";
import { CustomersResource } from "./resources/customers.js";
import { PaymentsResource } from "./resources/payments.js";
import { SubledgersResource } from "./resources/subledgers.js";
import { WebhooksResource } from "./resources/webhooks.js";

export class CosClient {
  readonly config: ResolvedCosConfig;
  readonly auth: OAuthTokenManager;
  readonly http: CosHttpClient;

  readonly customers: CustomersResource;
  readonly accounts: AccountsResource;
  readonly subledgers: SubledgersResource;
  readonly payments: PaymentsResource;
  readonly cards: CardsResource;
  readonly webhooks: WebhooksResource;

  constructor(config: CosClientConfig) {
    this.config = resolveConfig(config);
    this.auth = new OAuthTokenManager(this.config);
    this.http = new CosHttpClient(this.config, this.auth);

    this.customers = new CustomersResource(this.http);
    this.accounts = new AccountsResource(this.http);
    this.subledgers = new SubledgersResource(this.http);
    this.payments = new PaymentsResource(this.http);
    this.cards = new CardsResource(this.http);
    this.webhooks = new WebhooksResource(this.http, this.config);
  }

  getAccessToken(forceRefresh = false): Promise<string> {
    return this.auth.getAccessToken(forceRefresh);
  }
}
