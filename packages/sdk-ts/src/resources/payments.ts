import type { CosHttpClient } from "../http.js";
import {
  CreatePaymentInputSchema,
  type CreatePaymentInput,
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
}
