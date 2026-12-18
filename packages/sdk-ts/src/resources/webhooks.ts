import type { CosHttpClient } from "../http.js";
import type { ResolvedCosConfig } from "../config.js";
import {
  signWebhookPayload,
  verifyWebhookSignature,
  type VerifyWebhookOptions,
} from "../webhooks.js";
import type {
  ListParams,
  PaginatedResponse,
  RequestOptions,
  WebhookEvent,
  WebhookRegistration,
} from "../types.js";

export interface RegisterWebhookInput {
  url: string;
  events: string[];
  deliveryMethod?: "push" | "poll";
}

export class WebhooksResource {
  constructor(
    private readonly http: CosHttpClient,
    private readonly config: ResolvedCosConfig
  ) {}

  async register(
    input: RegisterWebhookInput,
    options?: RequestOptions
  ): Promise<WebhookRegistration> {
    return this.http.request<WebhookRegistration>({
      method: "POST",
      path: "/v1/webhooks/registrations",
      body: input,
      options,
      idempotent: true,
    });
  }

  async listRegistrations(
    options?: RequestOptions
  ): Promise<{ data: WebhookRegistration[] }> {
    return this.http.request<{ data: WebhookRegistration[] }>({
      method: "GET",
      path: "/v1/webhooks/registrations",
      options,
    });
  }

  async listEvents(
    params: ListParams & { eventType?: string } = {},
    options?: RequestOptions
  ): Promise<PaginatedResponse<WebhookEvent>> {
    return this.http.request<PaginatedResponse<WebhookEvent>>({
      method: "GET",
      path: "/v1/webhooks/events",
      query: {
        cursor: params.cursor,
        limit: params.limit,
        eventType: params.eventType,
      },
      options,
    });
  }

  async replayEvent(eventId: string, options?: RequestOptions): Promise<WebhookEvent> {
    return this.http.request<WebhookEvent>({
      method: "POST",
      path: `/v1/webhooks/events/${encodeURIComponent(eventId)}/replay`,
      options,
      idempotent: true,
    });
  }

  verifySignature(
    options: Omit<VerifyWebhookOptions, "secret"> & { secret?: string }
  ): boolean {
    const secret = options.secret ?? this.config.webhookSecret ?? "";
    return verifyWebhookSignature({ ...options, secret });
  }

  signPayload(payload: string, secret?: string, timestampSeconds?: number): string {
    return signWebhookPayload(payload, secret ?? this.config.webhookSecret ?? "", timestampSeconds);
  }
}
