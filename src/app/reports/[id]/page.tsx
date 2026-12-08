import { PanelShell } from "@/shared/components/panel-shell";
import { reportEditorController } from "@/modules/reports/controllers/reports-controller";
import { ReportEditor } from "@/modules/reports/views/report-editor";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await reportEditorController(id);
  return (
    <PanelShell title={data.report.title} active="reports" userName={data.userName}>
      <ReportEditor
        report={data.report}
        snapshot={data.snapshot}
        canWrite={data.canWrite}
      />
    </PanelShell>
  );
}
