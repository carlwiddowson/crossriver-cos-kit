import { NextResponse } from "next/server";
import { createSimulatorSubledger, getSimulatorState } from "@/lib/cos-simulator";

export async function GET() {
  const state = getSimulatorState();
  return NextResponse.json({
    data: state.subledgers,
    nextCursor: null,
    hasMore: false,
    total: state.subledgers.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sub = createSimulatorSubledger(body);
    return NextResponse.json(sub, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to create subledger" },
      { status: 400 }
    );
  }
}
