import { NextResponse } from "next/server";
import { issueSimulatorToken } from "@/lib/cos-simulator";

export async function POST(request: Request) {
  const raw = await request.text();
  const params = new URLSearchParams(raw);
  const grantType = params.get("grant_type");
  const clientId = params.get("client_id");
  const clientSecret = params.get("client_secret");

  if (grantType !== "client_credentials" || !clientId || !clientSecret) {
    return NextResponse.json(
      { error: "invalid_request", message: "Expected grant_type=client_credentials, client_id, client_secret" },
      { status: 400 }
    );
  }

  return NextResponse.json(issueSimulatorToken());
}
