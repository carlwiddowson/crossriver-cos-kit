import { NextResponse } from "next/server";
import { createDemoCosClient } from "@/lib/sdk-client";

export async function GET(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);

    const [masterOverview, subledgers, payments, crossBorderSettlements, webhookEvents] =
      await Promise.all([
        cos.accounts.getMaster(),
        cos.subledgers.list(),
        cos.payments.list(),
        cos.payments.listCrossBorderSettlements(),
        cos.webhooks.listEvents(),
      ]);

    return NextResponse.json({
      environment: cos.config.environment,
      masterOverview,
      subledgers: subledgers.data,
      payments: payments.data,
      crossBorderSettlements: crossBorderSettlements.data,
      webhookEvents: webhookEvents.data,
    });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to load COS dashboard" },
      { status: 500 }
    );
  }
}
