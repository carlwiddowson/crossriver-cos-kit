import { DashboardClient } from "@/components/DashboardClient";
import { getSimulatorState, reconcileMasterAccount } from "@/lib/cos-simulator";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const state = getSimulatorState();
  const masterOverview = reconcileMasterAccount(state);

  return (
    <DashboardClient
      initialData={{
        environment: process.env.COS_ENVIRONMENT ?? "simulator",
        masterOverview,
        subledgers: state.subledgers,
        payments: state.payments,
        crossBorderSettlements: state.crossBorderSettlements,
        webhookEvents: state.webhookEvents,
      }}
    />
  );
}
