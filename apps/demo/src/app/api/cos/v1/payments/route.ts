import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSimulatorPayment, getSimulatorState } from "@/lib/cos-simulator";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rail = url.searchParams.get("rail");
  const subledgerId = url.searchParams.get("subledgerId");
  const state = getSimulatorState();

  const filtered = state.payments.filter((p) => {
    if (rail && p.rail !== rail) return false;
    if (subledgerId && p.sourceSubledgerId !== subledgerId) return false;
    return true;
  });

  return NextResponse.json({
    data: filtered,
    nextCursor: null,
    hasMore: false,
    total: filtered.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const idempotencyKey =
      request.headers.get("idempotency-key") ?? body.idempotencyKey ?? randomUUID();

    const payment = createSimulatorPayment({
      sourceSubledgerId: body.sourceSubledgerId,
      rail: body.rail,
      amountCents: Number(body.amountCents),
      destination: body.destination,
      remittanceData: body.remittanceData,
      idempotencyKey,
    });
    return NextResponse.json(payment, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to execute payment" },
      { status: 400 }
    );
  }
}
