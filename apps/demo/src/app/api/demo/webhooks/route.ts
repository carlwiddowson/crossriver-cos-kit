import { NextResponse } from "next/server";
import { createDemoCosClient } from "@/lib/sdk-client";

export async function POST(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);
    const body = await request.json();

    if (body.action === "replay" && body.eventId) {
      const replayed = await cos.webhooks.replayEvent(body.eventId);
      return NextResponse.json(replayed);
    }

    if (body.action === "verify") {
      try {
        const verified = cos.webhooks.verifySignature({
          payload: String(body.payload ?? ""),
          signatureHeader: String(body.signatureHeader ?? ""),
          toleranceSeconds: 86400,
        });
        return NextResponse.json({ verified });
      } catch (err) {
        return NextResponse.json({
          verified: false,
          error: err instanceof Error ? err.message : "Invalid signature",
        });
      }
    }

    return NextResponse.json({ message: "Unknown webhook action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Webhook action failed" },
      { status: 400 }
    );
  }
}
