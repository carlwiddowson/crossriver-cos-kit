export type CosEnvironment = "simulator" | "sandbox" | "production";

export interface EnvironmentEndpoints {
  apiBaseUrl: string;
  authUrl: string;
}

export const ENVIRONMENT_ENDPOINTS: Record<CosEnvironment, EnvironmentEndpoints> = {
  simulator: {
    apiBaseUrl: "http://localhost:3000/api/cos",
    authUrl: "http://localhost:3000/api/cos/connect/token",
  },
  sandbox: {
    apiBaseUrl: "https://sandbox.crossriver.com/api",
    authUrl: "https://auth.sandbox.crossriver.com/connect/token",
  },
  production: {
    apiBaseUrl: "https://api.crossriver.com/api",
    authUrl: "https://auth.crossriver.com/connect/token",
  },
};

export interface RetryConfig {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export interface CosClientConfig {
  environment?: CosEnvironment;
  clientId: string;
  clientSecret: string;
  partnerId?: string;
  scope?: string;
  apiBaseUrl?: string;
  authUrl?: string;
  webhookSecret?: string;
  timeoutMs?: number;
  tokenRefreshBufferSeconds?: number;
  retry?: RetryConfig;
  fetch?: typeof globalThis.fetch;
}

export interface ResolvedCosConfig {
  environment: CosEnvironment;
  clientId: string;
  clientSecret: string;
  partnerId?: string;
  scope: string;
  apiBaseUrl: string;
  authUrl: string;
  webhookSecret?: string;
  timeoutMs: number;
  tokenRefreshBufferSeconds: number;
  retry: Required<RetryConfig>;
  fetch: typeof globalThis.fetch;
}

export function resolveConfig(config: CosClientConfig): ResolvedCosConfig {
  const environment = config.environment ?? "simulator";
  const defaults = ENVIRONMENT_ENDPOINTS[environment];
  return {
    environment,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    partnerId: config.partnerId,
    scope: config.scope ?? "cos.accounts cos.payments cos.customers cos.cards cos.webhooks",
    apiBaseUrl: (config.apiBaseUrl ?? defaults.apiBaseUrl).replace(/\/+$/, ""),
    authUrl: config.authUrl ?? defaults.authUrl,
    webhookSecret: config.webhookSecret,
    timeoutMs: config.timeoutMs ?? 30_000,
    tokenRefreshBufferSeconds: config.tokenRefreshBufferSeconds ?? 60,
    retry: {
      maxRetries: config.retry?.maxRetries ?? 3,
      baseDelayMs: config.retry?.baseDelayMs ?? 200,
      maxDelayMs: config.retry?.maxDelayMs ?? 5_000,
    },
    fetch: config.fetch ?? globalThis.fetch.bind(globalThis),
  };
}
