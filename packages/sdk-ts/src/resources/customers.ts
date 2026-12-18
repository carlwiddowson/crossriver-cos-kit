import type { CosHttpClient } from "../http.js";
import {
  CreateCustomerInputSchema,
  type CreateCustomerInput,
  type Customer,
  type ListParams,
  type PaginatedResponse,
  type RequestOptions,
} from "../types.js";
import { CosValidationError } from "../errors.js";

export class CustomersResource {
  constructor(private readonly http: CosHttpClient) {}

  async create(input: CreateCustomerInput, options?: RequestOptions): Promise<Customer> {
    const parsed = CreateCustomerInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new CosValidationError("Invalid customer input", parsed.error.issues);
    }
    return this.http.request<Customer>({
      method: "POST",
      path: "/v1/customers",
      body: parsed.data,
      options,
      idempotent: true,
    });
  }

  async get(customerId: string, options?: RequestOptions): Promise<Customer> {
    return this.http.request<Customer>({
      method: "GET",
      path: `/v1/customers/${encodeURIComponent(customerId)}`,
      options,
    });
  }

  async list(params: ListParams = {}, options?: RequestOptions): Promise<PaginatedResponse<Customer>> {
    return this.http.request<PaginatedResponse<Customer>>({
      method: "GET",
      path: "/v1/customers",
      query: { cursor: params.cursor, limit: params.limit },
      options,
    });
  }

  iterate(params: ListParams = {}, options?: RequestOptions): AsyncGenerator<Customer> {
    return this.http.paginate((p) => this.list(p, options), params);
  }
}
