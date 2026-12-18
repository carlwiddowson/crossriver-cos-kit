import { NextResponse } from "next/server";
import { replaySimulatorWebhook } from "@/lib/cos-simulator";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const replayed = replaySimulatorWebhook(id);
    return NextResponse.json(replayed);
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to replay webhook" },
      { status: 404 }
    );
  }
}
