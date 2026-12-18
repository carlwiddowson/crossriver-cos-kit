import { NextResponse } from "next/server";
import { getSimulatorState } from "@/lib/cos-simulator";

export async function GET() {
  const state = getSimulatorState();
  return NextResponse.json({
    data: state.webhookEvents,
    nextCursor: null,
    hasMore: false,
    total: state.webhookEvents.length,
  });
}
