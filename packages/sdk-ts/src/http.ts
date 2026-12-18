import { randomUUID } from "node:crypto";
import type { ResolvedCosConfig } from "./config.js";
import type { OAuthTokenManager } from "./auth.js";
import { CosApiError } from "./errors.js";
import type { ListParams, PaginatedResponse, RequestOptions } from "./types.js";

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

export interface HttpRequestParams {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  options?: RequestOptions;
  idempotent?: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CosHttpClient {
  constructor(
    private readonly config: ResolvedCosConfig,
    private readonly auth: OAuthTokenManager
  ) {}

  async request<T>(params: HttpRequestParams): Promise<T> {
    const url = this.buildUrl(params.path, params.query);
    const idempotencyKey =
      params.options?.idempotencyKey ??
      (params.idempotent || params.method === "POST" ? randomUUID() : undefined);

    const { maxRetries, baseDelayMs, maxDelayMs } = this.config.retry;
    let refreshedOn401 = false;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const token = await this.auth.getAccessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(this.config.partnerId ? { "X-CRB-Partner-Id": this.config.partnerId } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        ...params.options?.headers,
      };

      let bodyStr: string | undefined;
      if (params.body !== undefined) {
        headers["Content-Type"] = "application/json";
        bodyStr = JSON.stringify(params.body);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

      try {
        const res = await this.config.fetch(url, {
          method: params.method,
          headers,
          body: bodyStr,
          signal: params.options?.signal ?? controller.signal,
        });

        clearTimeout(timeoutId);

        if (res.status === 401 && !refreshedOn401) {
          refreshedOn401 = true;
          this.auth.invalidate();
          await this.auth.getAccessToken(true);
          continue;
        }

        if (res.ok) {
          if (res.status === 204) {
            return undefined as T;
          }
          return (await res.json()) as T;
        }

        const errorPayload = await this.safeParseJson(res);
        const requestId = res.headers.get("x-request-id") ?? undefined;
        const apiError = new CosApiError(
          errorPayload?.message ?? `COS API request failed with HTTP ${res.status}`,
          {
            status: res.status,
            code: errorPayload?.code,
            requestId,
            details: errorPayload,
          }
        );

        if (RETRYABLE_STATUSES.has(res.status) && attempt < maxRetries) {
          const retryAfterHeader = res.headers.get("retry-after");
          const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : NaN;
          const delayMs = Number.isFinite(retryAfterMs)
            ? Math.min(retryAfterMs, maxDelayMs)
            : this.computeBackoffMs(attempt, baseDelayMs, maxDelayMs);
          await sleep(delayMs);
          continue;
        }

        throw apiError;
      } catch (err) {
        clearTimeout(timeoutId);
        if (err instanceof CosApiError) {
          throw err;
        }
        if (attempt < maxRetries) {
          await sleep(this.computeBackoffMs(attempt, baseDelayMs, maxDelayMs));
          continue;
        }
        throw err;
      }
    }

    throw new CosApiError("Exhausted retry attempts", { status: 503 });
  }

  async *paginate<T, P extends ListParams>(
    fetcher: (params: P) => Promise<PaginatedResponse<T>>,
    initialParams: P
  ): AsyncGenerator<T, void, unknown> {
    let cursor = initialParams.cursor;
    while (true) {
      const page = await fetcher({ ...initialParams, cursor });
      for (const item of page.data) {
        yield item;
      }
      if (!page.hasMore || !page.nextCursor) {
        break;
      }
      cursor = page.nextCursor;
    }
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined>
  ): string {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const url = new URL(`${this.config.apiBaseUrl}${cleanPath}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }
    return url.toString();
  }

  private computeBackoffMs(attempt: number, baseMs: number, maxMs: number): number {
    const exp = Math.min(maxMs, baseMs * 2 ** attempt);
    const jitter = Math.random() * exp * 0.35;
    return Math.round(exp + jitter);
  }

  private async safeParseJson(res: Response): Promise<{ message?: string; code?: string } | null> {
    try {
      return (await res.json()) as { message?: string; code?: string };
    } catch {
      return null;
    }
  }
}
