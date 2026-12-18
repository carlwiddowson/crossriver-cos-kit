import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "crossriver-cos-sdk";
import { SIMULATOR_WEBHOOK_SECRET } from "@/lib/cos-simulator";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const valid = verifyWebhookSignature({
      payload: String(body.payload ?? ""),
      signatureHeader: String(body.signatureHeader ?? ""),
      secret: body.secret ?? SIMULATOR_WEBHOOK_SECRET,
      toleranceSeconds: 86400, // generous for interactive replay tests
    });
    return NextResponse.json({ verified: valid });
  } catch (err) {
    return NextResponse.json(
      { verified: false, error: err instanceof Error ? err.message : "Verification failed" },
      { status: 200 }
    );
  }
}
