import type { CosHttpClient } from "../http.js";
import {
  CreateCrossBorderSettlementInputSchema,
  CreatePaymentInputSchema,
  type CreateCrossBorderSettlementInput,
  type CreatePaymentInput,
  type CrossBorderCorridor,
  type CrossBorderSettlement,
  type ListParams,
  type PaginatedResponse,
  type Payment,
  type PaymentRail,
  type RequestOptions,
} from "../types.js";
import { CosValidationError } from "../errors.js";

export interface ListPaymentsParams extends ListParams {
  rail?: PaymentRail;
  subledgerId?: string;
}

export interface ListCrossBorderSettlementsParams extends ListParams {
  corridor?: CrossBorderCorridor;
  subledgerId?: string;
}

export class PaymentsResource {
  constructor(private readonly http: CosHttpClient) {}

  async create(input: CreatePaymentInput, options?: RequestOptions): Promise<Payment> {
    const parsed = CreatePaymentInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new CosValidationError("Invalid payment input", parsed.error.issues);
    }
    return this.http.request<Payment>({
      method: "POST",
      path: "/v1/payments",
      body: parsed.data,
      options: {
        ...options,
        idempotencyKey: parsed.data.idempotencyKey ?? options?.idempotencyKey,
      },
      idempotent: true,
    });
  }

  async get(paymentId: string, options?: RequestOptions): Promise<Payment> {
    return this.http.request<Payment>({
      method: "GET",
      path: `/v1/payments/${encodeURIComponent(paymentId)}`,
      options,
    });
  }

  async list(
    params: ListPaymentsParams = {},
    options?: RequestOptions
  ): Promise<PaginatedResponse<Payment>> {
    return this.http.request<PaginatedResponse<Payment>>({
      method: "GET",
      path: "/v1/payments",
      query: {
        cursor: params.cursor,
        limit: params.limit,
        rail: params.rail,
        subledgerId: params.subledgerId,
      },
      options,
    });
  }

  iterate(params: ListPaymentsParams = {}, options?: RequestOptions): AsyncGenerator<Payment> {
    return this.http.paginate((p) => this.list(p, options), params);
  }

  async cancel(paymentId: string, options?: RequestOptions): Promise<Payment> {
    return this.http.request<Payment>({
      method: "POST",
      path: `/v1/payments/${encodeURIComponent(paymentId)}/cancel`,
      options,
      idempotent: true,
    });
  }

  async createCrossBorderSettlement(
    input: CreateCrossBorderSettlementInput,
    options?: RequestOptions
  ): Promise<CrossBorderSettlement> {
    const parsed = CreateCrossBorderSettlementInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new CosValidationError("Invalid cross-border settlement input", parsed.error.issues);
    }
    return this.http.request<CrossBorderSettlement>({
      method: "POST",
      path: "/v1/payments/cross-border",
      body: parsed.data,
      options: {
        ...options,
        idempotencyKey: parsed.data.idempotencyKey ?? options?.idempotencyKey,
      },
      idempotent: true,
    });
  }

  async getCrossBorderSettlement(
    settlementId: string,
    options?: RequestOptions
  ): Promise<CrossBorderSettlement> {
    return this.http.request<CrossBorderSettlement>({
      method: "GET",
      path: `/v1/payments/cross-border/${encodeURIComponent(settlementId)}`,
      options,
    });
  }

  async listCrossBorderSettlements(
    params: ListCrossBorderSettlementsParams = {},
    options?: RequestOptions
  ): Promise<PaginatedResponse<CrossBorderSettlement>> {
    return this.http.request<PaginatedResponse<CrossBorderSettlement>>({
      method: "GET",
      path: "/v1/payments/cross-border",
      query: {
        cursor: params.cursor,
        limit: params.limit,
        corridor: params.corridor,
        subledgerId: params.subledgerId,
      },
      options,
    });
  }
}
