import { NextResponse } from "next/server";
import { createDemoCosClient } from "@/lib/sdk-client";

export async function POST(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);
    const body = await request.json();

    const payment = await cos.payments.create({
      sourceSubledgerId: body.sourceSubledgerId,
      rail: body.rail,
      amountCents: Number(body.amountCents),
      destination: body.destination,
      remittanceData: body.remittanceData || undefined,
      idempotencyKey: body.idempotencyKey || undefined,
    });
    return NextResponse.json(payment, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Payment execution failed" },
      { status: 400 }
    );
  }
}
