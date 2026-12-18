import type { CosHttpClient } from "../http.js";
import {
  CreateCardInputSchema,
  type Card,
  type CreateCardInput,
  type ListParams,
  type PaginatedResponse,
  type RequestOptions,
} from "../types.js";
import { CosValidationError } from "../errors.js";

export class CardsResource {
  constructor(private readonly http: CosHttpClient) {}

  async create(input: CreateCardInput, options?: RequestOptions): Promise<Card> {
    const parsed = CreateCardInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new CosValidationError("Invalid card input", parsed.error.issues);
    }
    return this.http.request<Card>({
      method: "POST",
      path: "/v1/cards",
      body: parsed.data,
      options,
      idempotent: true,
    });
  }

  async get(cardId: string, options?: RequestOptions): Promise<Card> {
    return this.http.request<Card>({
      method: "GET",
      path: `/v1/cards/${encodeURIComponent(cardId)}`,
      options,
    });
  }

  async list(params: ListParams = {}, options?: RequestOptions): Promise<PaginatedResponse<Card>> {
    return this.http.request<PaginatedResponse<Card>>({
      method: "GET",
      path: "/v1/cards",
      query: { cursor: params.cursor, limit: params.limit },
      options,
    });
  }

  iterate(params: ListParams = {}, options?: RequestOptions): AsyncGenerator<Card> {
    return this.http.paginate((p) => this.list(p, options), params);
  }

  async freeze(cardId: string, options?: RequestOptions): Promise<Card> {
    return this.http.request<Card>({
      method: "POST",
      path: `/v1/cards/${encodeURIComponent(cardId)}/freeze`,
      options,
      idempotent: true,
    });
  }

  async unfreeze(cardId: string, options?: RequestOptions): Promise<Card> {
    return this.http.request<Card>({
      method: "POST",
      path: `/v1/cards/${encodeURIComponent(cardId)}/unfreeze`,
      options,
      idempotent: true,
    });
  }
}
