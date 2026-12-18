import type { CosHttpClient } from "../http.js";
import {
  CreateSubledgerInputSchema,
  type CreateSubledgerInput,
  type LedgerEntry,
  type ListParams,
  type PaginatedResponse,
  type RequestOptions,
  type Subledger,
} from "../types.js";
import { CosValidationError } from "../errors.js";

export class SubledgersResource {
  constructor(private readonly http: CosHttpClient) {}

  async create(input: CreateSubledgerInput, options?: RequestOptions): Promise<Subledger> {
    const parsed = CreateSubledgerInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new CosValidationError("Invalid subledger input", parsed.error.issues);
    }
    return this.http.request<Subledger>({
      method: "POST",
      path: "/v1/subledgers",
      body: parsed.data,
      options,
      idempotent: true,
    });
  }

  async get(subledgerId: string, options?: RequestOptions): Promise<Subledger> {
    return this.http.request<Subledger>({
      method: "GET",
      path: `/v1/subledgers/${encodeURIComponent(subledgerId)}`,
      options,
    });
  }

  async list(
    params: ListParams & { masterAccountNumber?: string } = {},
    options?: RequestOptions
  ): Promise<PaginatedResponse<Subledger>> {
    return this.http.request<PaginatedResponse<Subledger>>({
      method: "GET",
      path: "/v1/subledgers",
      query: {
        cursor: params.cursor,
        limit: params.limit,
        masterAccountNumber: params.masterAccountNumber,
      },
      options,
    });
  }

  iterate(
    params: ListParams & { masterAccountNumber?: string } = {},
    options?: RequestOptions
  ): AsyncGenerator<Subledger> {
    return this.http.paginate((p) => this.list(p, options), params);
  }

  async getLedgerEntries(
    subledgerId: string,
    params: ListParams = {},
    options?: RequestOptions
  ): Promise<PaginatedResponse<LedgerEntry>> {
    return this.http.request<PaginatedResponse<LedgerEntry>>({
      method: "GET",
      path: `/v1/subledgers/${encodeURIComponent(subledgerId)}/entries`,
      query: { cursor: params.cursor, limit: params.limit },
      options,
    });
  }

  async fund(
    subledgerId: string,
    amountCents: number,
    description = "Master FBO allocation",
    options?: RequestOptions
  ): Promise<Subledger> {
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      throw new CosValidationError("amountCents must be a positive integer");
    }
    return this.http.request<Subledger>({
      method: "POST",
      path: `/v1/subledgers/${encodeURIComponent(subledgerId)}/fund`,
      body: { amountCents, description },
      options,
      idempotent: true,
    });
  }

  async close(subledgerId: string, options?: RequestOptions): Promise<Subledger> {
    return this.http.request<Subledger>({
      method: "POST",
      path: `/v1/subledgers/${encodeURIComponent(subledgerId)}/close`,
      options,
      idempotent: true,
    });
  }
}
