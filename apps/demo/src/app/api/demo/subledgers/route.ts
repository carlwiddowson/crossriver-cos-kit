import { NextResponse } from "next/server";
import { createDemoCosClient } from "@/lib/sdk-client";

export async function POST(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const cos = createDemoCosClient(origin);
    const body = await request.json();

    if (body.action === "fund" && body.subledgerId) {
      const updated = await cos.subledgers.fund(
        body.subledgerId,
        Number(body.amountCents),
        body.description ?? "Master FBO allocation"
      );
      return NextResponse.json(updated);
    }

    const created = await cos.subledgers.create({
      masterAccountNumber: body.masterAccountNumber ?? "8900000001",
      title: body.title,
      ownerName: body.ownerName,
      ownerRole: body.ownerRole ?? "seller",
      initialFundingCents: Number(body.initialFundingCents ?? 0),
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Subledger action failed" },
      { status: 400 }
    );
  }
}
