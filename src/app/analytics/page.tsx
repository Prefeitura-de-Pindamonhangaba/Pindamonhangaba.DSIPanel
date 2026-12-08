import { getAnalyticsPageController } from "@/modules/tickets/controllers/analytics-page-controller";
import { AnalyticsPage } from "@/modules/tickets/views/analytics-page";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <AnalyticsPage data={await getAnalyticsPageController(await searchParams)} />
  );
}
