export class CosError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CosError";
  }
}

export class CosApiError extends CosError {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(
    message: string,
    params: { status: number; code?: string; requestId?: string; details?: unknown }
  ) {
    super(message);
    this.name = "CosApiError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export class CosAuthError extends CosError {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "CosAuthError";
    this.status = status;
  }
}

export class CosWebhookSignatureError extends CosError {
  constructor(message: string) {
    super(message);
    this.name = "CosWebhookSignatureError";
  }
}

export class CosValidationError extends CosError {
  readonly issues: unknown;
  constructor(message: string, issues?: unknown) {
    super(message);
    this.name = "CosValidationError";
    this.issues = issues;
  }
}
