import { NextResponse } from "next/server";
import { createDemoCosClient } from "@/lib/sdk-client";

export async function GET(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);
    const list = await cos.payments.listCrossBorderSettlements();
    return NextResponse.json(list);
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to list cross-border settlements" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);
    const body = await request.json();

    const settlement = await cos.payments.createCrossBorderSettlement({
      sourceSubledgerId: body.sourceSubledgerId,
      corridor: body.corridor,
      fundingMode: body.fundingMode ?? "PACS_008",
      amountCents: Number(body.amountCents),
      senderBankName: body.senderBankName || undefined,
      senderRoutingNumber: body.senderRoutingNumber || undefined,
      recipientName: body.recipientName,
      destinationAddress: body.destinationAddress,
      destinationTag:
        body.destinationTag !== undefined && body.destinationTag !== ""
          ? Number(body.destinationTag)
          : undefined,
      issuer: body.issuer || undefined,
      escrowEnabled: Boolean(body.escrowEnabled),
      escrowCondition: body.escrowCondition || undefined,
      remittanceData: body.remittanceData || undefined,
      idempotencyKey: body.idempotencyKey || undefined,
    });

    return NextResponse.json(settlement, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Cross-border settlement failed" },
      { status: 400 }
    );
  }
}
