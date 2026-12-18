import { NextResponse } from "next/server";
import { getSimulatorState } from "@/lib/cos-simulator";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const state = getSimulatorState();
  const entries = state.ledgerEntries.filter((e) => e.subledgerId === id);
  return NextResponse.json({ data: entries, nextCursor: null, hasMore: false, total: entries.length });
}
