import { createHmac, timingSafeEqual } from "node:crypto";
import { CosWebhookSignatureError } from "./errors.js";

export interface ParsedCosSignature {
  timestamp: number;
  signatures: string[];
}

export interface VerifyWebhookOptions {
  /** Raw request body string (exact bytes/UTF-8 string received) */
  payload: string;
  /** Value of the `cos-signature` HTTP header (e.g. `t=1734460000,v1=abcdef...`) */
  signatureHeader: string;
  /** Shared webhook signing secret */
  secret: string;
  /** Maximum allowed clock drift / replay window in seconds (default: 1200s / 20 minutes per Cross River docs) */
  toleranceSeconds?: number;
  /** Optional current unix timestamp in seconds (primarily for deterministic testing) */
  nowSeconds?: number;
}

/**
 * Generates a Cross River COS `cos-signature` header value:
 * `t=<unix_seconds>,v1=<hmac_sha256_hex>` over `<timestamp>.<payload>`.
 */
export function signWebhookPayload(
  payload: string,
  secret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const signedContent = `${timestampSeconds}.${payload}`;
  const digest = createHmac("sha256", secret).update(signedContent, "utf8").digest("hex");
  return `t=${timestampSeconds},v1=${digest}`;
}

export function parseCosSignatureHeader(header: string): ParsedCosSignature {
  if (!header || typeof header !== "string") {
    throw new CosWebhookSignatureError("Missing cos-signature header");
  }

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of header.split(",")) {
    const [rawKey, rawVal] = part.trim().split("=");
    const key = rawKey?.trim();
    const val = rawVal?.trim();
    if (!key || !val) continue;

    if (key === "t") {
      const parsed = Number.parseInt(val, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new CosWebhookSignatureError("Invalid timestamp in cos-signature header");
      }
      timestamp = parsed;
    } else if (key === "v1") {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    throw new CosWebhookSignatureError(
      "Malformed cos-signature header: expected t=<timestamp>,v1=<hex_signature>"
    );
  }

  return { timestamp, signatures };
}

/**
 * Verifies a Cross River COS webhook HMAC-SHA256 signature using timing-safe comparison
 * and enforces a replay-protection timestamp window.
 */
export function verifyWebhookSignature(options: VerifyWebhookOptions): boolean {
  const {
    payload,
    signatureHeader,
    secret,
    toleranceSeconds = 1200,
    nowSeconds = Math.floor(Date.now() / 1000),
  } = options;

  if (!secret) {
    throw new CosWebhookSignatureError("Webhook secret is required for verification");
  }

  const { timestamp, signatures } = parseCosSignatureHeader(signatureHeader);

  if (toleranceSeconds > 0 && Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    throw new CosWebhookSignatureError(
      `Webhook timestamp ${timestamp} is outside the allowed ${toleranceSeconds}s tolerance window`
    );
  }

  const signedContent = `${timestamp}.${payload}`;
  const expectedHex = createHmac("sha256", secret)
    .update(signedContent, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const candidate of signatures) {
    const candidateBuf = Buffer.from(candidate, "utf8");
    if (
      candidateBuf.length === expectedBuf.length &&
      timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }

  throw new CosWebhookSignatureError("Webhook HMAC-SHA256 signature mismatch");
}
