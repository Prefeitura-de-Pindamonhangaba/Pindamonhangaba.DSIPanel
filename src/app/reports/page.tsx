import { reportsPageController } from "@/modules/reports/controllers/reports-controller";
import { ReportsPage } from "@/modules/reports/views/reports-page";

export default async function Page() {
  return <ReportsPage {...(await reportsPageController())} />;
}
