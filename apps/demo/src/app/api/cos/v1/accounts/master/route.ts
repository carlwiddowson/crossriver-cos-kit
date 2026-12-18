import { NextResponse } from "next/server";
import { getSimulatorState, reconcileMasterAccount } from "@/lib/cos-simulator";

export async function GET() {
  const state = getSimulatorState();
  return NextResponse.json(reconcileMasterAccount(state));
}
