import type { ResolvedCosConfig } from "./config.js";
import { CosAuthError } from "./errors.js";

export interface OAuthToken {
  accessToken: string;
  tokenType: string;
  expiresAtMs: number;
  scope?: string;
}

interface RawTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in: number;
  scope?: string;
}

export class OAuthTokenManager {
  private cachedToken: OAuthToken | null = null;
  private inflightRefresh: Promise<OAuthToken> | null = null;
  private readonly now: () => number;

  constructor(
    private readonly config: ResolvedCosConfig,
    now: () => number = () => Date.now()
  ) {
    this.now = now;
  }

  async getAccessToken(forceRefresh = false): Promise<string> {
    const bufferMs = this.config.tokenRefreshBufferSeconds * 1000;
    if (
      !forceRefresh &&
      this.cachedToken &&
      this.now() + bufferMs < this.cachedToken.expiresAtMs
    ) {
      return this.cachedToken.accessToken;
    }

    if (!this.inflightRefresh) {
      this.inflightRefresh = this.fetchNewToken().finally(() => {
        this.inflightRefresh = null;
      });
    }

    const token = await this.inflightRefresh;
    return token.accessToken;
  }

  invalidate(): void {
    this.cachedToken = null;
  }

  getCachedToken(): OAuthToken | null {
    return this.cachedToken;
  }

  private async fetchNewToken(): Promise<OAuthToken> {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      scope: this.config.scope,
    });

    const response = await this.config.fetch(this.config.authUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new CosAuthError(
        `Failed to obtain COS OAuth access token (HTTP ${response.status}): ${text || response.statusText}`,
        response.status
      );
    }

    const data = (await response.json()) as RawTokenResponse;
    if (!data.access_token || typeof data.expires_in !== "number") {
      throw new CosAuthError("Invalid OAuth token response from COS auth server");
    }

    const token: OAuthToken = {
      accessToken: data.access_token,
      tokenType: data.token_type ?? "Bearer",
      expiresAtMs: this.now() + data.expires_in * 1000,
      scope: data.scope,
    };
    this.cachedToken = token;
    return token;
  }
}
