import { NextResponse } from "next/server";
import { fundSimulatorSubledger } from "@/lib/cos-simulator";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const sub = fundSimulatorSubledger(id, Number(body.amountCents), body.description);
    return NextResponse.json(sub);
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to fund subledger" },
      { status: 400 }
    );
  }
}
