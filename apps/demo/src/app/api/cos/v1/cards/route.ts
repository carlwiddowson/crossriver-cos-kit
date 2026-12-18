import { NextResponse } from "next/server";
import { getSimulatorState } from "@/lib/cos-simulator";

export async function GET() {
  const state = getSimulatorState();
  return NextResponse.json({ data: state.cards, nextCursor: null, hasMore: false, total: state.cards.length });
}
