import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createSimulatorCrossBorderSettlement,
  getSimulatorState,
} from "@/lib/cos-simulator";

export async function GET(request: Request) {
  const state = getSimulatorState();
  const { searchParams } = new URL(request.url);
  const corridor = searchParams.get("corridor");
  const subledgerId = searchParams.get("subledgerId");

  let items = state.crossBorderSettlements;
  if (corridor) {
    items = items.filter((s) => s.corridor === corridor);
  }
  if (subledgerId) {
    items = items.filter((s) => s.sourceSubledgerId === subledgerId);
  }

  return NextResponse.json({
    data: items,
    nextCursor: null,
    hasMore: false,
    total: items.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const idempotencyKey =
      request.headers.get("Idempotency-Key") ??
      body.idempotencyKey ??
      `idem_cbs_${randomUUID().slice(0, 10)}`;

    const settlement = createSimulatorCrossBorderSettlement({
      sourceSubledgerId: body.sourceSubledgerId,
      corridor: body.corridor,
      fundingMode: body.fundingMode,
      amountCents: Number(body.amountCents),
      senderBankName: body.senderBankName,
      senderRoutingNumber: body.senderRoutingNumber,
      recipientName: body.recipientName,
      destinationAddress: body.destinationAddress,
      destinationTag:
        body.destinationTag !== undefined && body.destinationTag !== ""
          ? Number(body.destinationTag)
          : undefined,
      issuer: body.issuer,
      escrowEnabled: Boolean(body.escrowEnabled),
      escrowCondition: body.escrowCondition,
      remittanceData: body.remittanceData,
      idempotencyKey,
    });

    return NextResponse.json(settlement, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to execute cross-border settlement" },
      { status: 400 }
    );
  }
}
