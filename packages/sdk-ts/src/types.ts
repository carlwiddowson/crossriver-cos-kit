import { z } from "zod";

export const PaymentRailSchema = z.enum([
  "ACH",
  "SAME_DAY_ACH",
  "RTP",
  "FEDNOW",
  "WIRE",
  "STABLECOIN",
]);
export type PaymentRail = z.infer<typeof PaymentRailSchema>;

export const PaymentStatusSchema = z.enum([
  "pending",
  "processing",
  "settled",
  "failed",
  "canceled",
  "returned",
]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const KycStatusSchema = z.enum([
  "pending",
  "in_review",
  "approved",
  "rejected",
]);
export type KycStatus = z.infer<typeof KycStatusSchema>;

export const CustomerSchema = z.object({
  id: z.string(),
  type: z.enum(["individual", "business"]),
  legalName: z.string(),
  email: z.string().email(),
  kycStatus: KycStatusSchema,
  taxIdLast4: z.string().optional(),
  createdAt: z.string(),
  metadata: z.record(z.string(), z.string()).optional(),
});
export type Customer = z.infer<typeof CustomerSchema>;

export const CreateCustomerInputSchema = z.object({
  type: z.enum(["individual", "business"]),
  legalName: z.string().min(1),
  email: z.string().email(),
  taxIdLast4: z.string().length(4).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
});
export type CreateCustomerInput = z.infer<typeof CreateCustomerInputSchema>;

export const MasterAccountSchema = z.object({
  id: z.string(),
  masterAccountNumber: z.string(),
  routingNumber: z.string(),
  title: z.string(),
  accountType: z.enum(["FBO", "OPERATING", "SETTLEMENT"]),
  currency: z.literal("USD"),
  balanceCents: z.number().int(),
  allocatedCents: z.number().int(),
  unallocatedCents: z.number().int(),
  status: z.enum(["open", "frozen", "closed"]),
  updatedAt: z.string(),
});
export type MasterAccount = z.infer<typeof MasterAccountSchema>;

export const SubledgerSchema = z.object({
  id: z.string(),
  masterAccountNumber: z.string(),
  accountNumber: z.string(),
  routingNumber: z.string(),
  title: z.string(),
  ownerName: z.string(),
  ownerRole: z.enum(["seller", "creator", "merchant", "treasury"]).default("seller"),
  customerId: z.string().optional(),
  currency: z.literal("USD"),
  balanceCents: z.number().int(),
  availableBalanceCents: z.number().int(),
  pendingCents: z.number().int(),
  status: z.enum(["open", "frozen", "closed"]),
  createdAt: z.string(),
  metadata: z.record(z.string(), z.string()).optional(),
});
export type Subledger = z.infer<typeof SubledgerSchema>;

export const CreateSubledgerInputSchema = z.object({
  masterAccountNumber: z.string().min(4),
  title: z.string().min(2),
  ownerName: z.string().min(2),
  ownerRole: z.enum(["seller", "creator", "merchant", "treasury"]).optional(),
  customerId: z.string().optional(),
  initialFundingCents: z.number().int().min(0).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
});
export type CreateSubledgerInput = z.infer<typeof CreateSubledgerInputSchema>;

export const LedgerEntrySchema = z.object({
  id: z.string(),
  subledgerId: z.string(),
  paymentId: z.string().optional(),
  direction: z.enum(["credit", "debit"]),
  amountCents: z.number().int().positive(),
  balanceAfterCents: z.number().int(),
  description: z.string(),
  rail: PaymentRailSchema.optional(),
  createdAt: z.string(),
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const PaymentDestinationSchema = z.object({
  recipientName: z.string().min(1),
  accountNumber: z.string().optional(),
  routingNumber: z.string().optional(),
  walletAddress: z.string().optional(),
  stablecoinAsset: z.enum(["USDC", "RLUSD", "PYUSD"]).optional(),
  network: z.enum(["XRPL", "ETHEREUM", "BASE", "SOLANA"]).optional(),
});
export type PaymentDestination = z.infer<typeof PaymentDestinationSchema>;

export const PaymentSchema = z.object({
  id: z.string(),
  idempotencyKey: z.string(),
  sourceSubledgerId: z.string(),
  sourceAccountNumber: z.string(),
  masterAccountNumber: z.string(),
  rail: PaymentRailSchema,
  networkPlatform: z.enum(["TCH", "FedNow", "Nacha", "Fedwire", "OnChain"]).optional(),
  amountCents: z.number().int().positive(),
  feeCents: z.number().int().min(0),
  currency: z.literal("USD"),
  status: PaymentStatusSchema,
  destination: PaymentDestinationSchema,
  remittanceData: z.string().max(140).optional(),
  uetr: z.string().optional(),
  estimatedSettlement: z.string(),
  settledAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Payment = z.infer<typeof PaymentSchema>;

export const CreatePaymentInputSchema = z.object({
  sourceSubledgerId: z.string().min(1),
  rail: PaymentRailSchema,
  amountCents: z.number().int().positive(),
  destination: PaymentDestinationSchema,
  remittanceData: z.string().max(140).optional(),
  idempotencyKey: z.string().optional(),
});
export type CreatePaymentInput = z.infer<typeof CreatePaymentInputSchema>;

export const CardSchema = z.object({
  id: z.string(),
  subledgerId: z.string(),
  customerId: z.string().optional(),
  cardholderName: z.string(),
  last4: z.string().length(4),
  brand: z.enum(["VISA", "MASTERCARD"]),
  type: z.enum(["virtual", "physical"]),
  status: z.enum(["active", "frozen", "closed"]),
  spendLimitCents: z.number().int().positive(),
  spentCents: z.number().int().min(0),
  createdAt: z.string(),
});
export type Card = z.infer<typeof CardSchema>;

export const CreateCardInputSchema = z.object({
  subledgerId: z.string().min(1),
  customerId: z.string().optional(),
  cardholderName: z.string().min(2),
  brand: z.enum(["VISA", "MASTERCARD"]).default("VISA"),
  type: z.enum(["virtual", "physical"]).default("virtual"),
  spendLimitCents: z.number().int().positive(),
});
export type CreateCardInput = z.infer<typeof CreateCardInputSchema>;

export const WebhookRegistrationSchema = z.object({
  id: z.string(),
  url: z.string().url(),
  events: z.array(z.string()),
  deliveryMethod: z.enum(["push", "poll"]).default("push"),
  active: z.boolean(),
  createdAt: z.string(),
});
export type WebhookRegistration = z.infer<typeof WebhookRegistrationSchema>;

export const WebhookEventSchema = z.object({
  id: z.string(),
  deliveryId: z.string(),
  eventType: z.string(),
  resourceType: z.string(),
  resourceId: z.string(),
  timestamp: z.number().int(),
  signature: z.string(),
  rawBody: z.string(),
  data: z.record(z.string(), z.unknown()),
  verified: z.boolean().optional(),
  createdAt: z.string(),
});
export type WebhookEvent = z.infer<typeof WebhookEventSchema>;

export interface PaginatedResponse<T> {
  data: T[];
  nextCursor?: string | null;
  hasMore: boolean;
  total?: number;
}

export interface ListParams {
  cursor?: string;
  limit?: number;
}

export interface RequestOptions {
  idempotencyKey?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
