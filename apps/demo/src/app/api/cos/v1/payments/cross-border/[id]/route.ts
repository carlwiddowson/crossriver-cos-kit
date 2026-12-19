import { NextResponse } from "next/server";
import { getSimulatorState } from "@/lib/cos-simulator";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const state = getSimulatorState();
  const found = state.crossBorderSettlements.find((s) => s.id === id);
  if (!found) {
    return NextResponse.json({ message: `Cross-border settlement ${id} not found` }, { status: 404 });
  }
  return NextResponse.json(found);
}
