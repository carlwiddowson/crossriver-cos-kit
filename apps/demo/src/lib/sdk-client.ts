import { CosClient, type CosEnvironment } from "crossriver-cos-sdk";
import { SIMULATOR_WEBHOOK_SECRET } from "./cos-simulator";

export function createDemoCosClient(origin?: string): CosClient {
  const env = (process.env.COS_ENVIRONMENT as CosEnvironment | undefined) ?? "simulator";
  const baseOrigin = origin ?? process.env.COS_SIMULATOR_ORIGIN ?? "http://127.0.0.1:3000";

  return new CosClient({
    environment: env,
    clientId: process.env.COS_CLIENT_ID ?? "crb_demo_marketplace_client",
    clientSecret: process.env.COS_CLIENT_SECRET ?? "crb_demo_secret_2026",
    partnerId: process.env.COS_PARTNER_ID ?? "partner_crb_demo_001",
    webhookSecret: SIMULATOR_WEBHOOK_SECRET,
    ...(env === "simulator"
      ? {
          apiBaseUrl: `${baseOrigin}/api/cos`,
          authUrl: `${baseOrigin}/api/cos/connect/token`,
        }
      : {}),
  });
}
