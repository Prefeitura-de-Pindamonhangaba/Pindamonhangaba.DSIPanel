import { reportPrintController } from "@/modules/reports/controllers/reports-controller";
import { ReportPrint } from "@/modules/reports/views/report-print";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ versao?: string }>;
}) {
  const { id } = await params;
  const { versao } = await searchParams;
  const data = await reportPrintController(id, versao);
  return <ReportPrint data={data} />;
}
