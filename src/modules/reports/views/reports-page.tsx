import Link from "next/link";
import { PanelShell } from "@/shared/components/panel-shell";
import type { ReportSummary } from "../models/report-types";
import { NewReportForm } from "./new-report-form";

const date = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};
const stamp = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));

export function ReportsPage({
  reports,
  userName,
  canWrite,
  defaults,
}: {
  reports: ReportSummary[];
  userName: string;
  canWrite: boolean;
  defaults: { from: string; to: string };
}) {
  return (
    <PanelShell title="Relatórios" active="reports" userName={userName}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DOCUMENTOS INSTITUCIONAIS</p>
          <h1>Relatórios</h1>
        </div>
      </div>
      <p className="page-introduction">
        Relatório de chamados atendidos por categoria, editado nesta página e
        impresso em PDF com o timbre da Prefeitura. Os blocos de dados usam a
        captura do GLPI; ao publicar, os números são congelados na versão — o que
        ficou publicado não muda depois.
      </p>

      {canWrite ? (
        <NewReportForm defaults={defaults} />
      ) : (
        <p className="data-notices" role="status">
          Seu perfil permite apenas leitura dos relatórios publicados.
        </p>
      )}

      <section className="report-list">
        <h2>Relatórios existentes</h2>
        {reports.length === 0 ? (
          <p className="empty-state">
            Nenhum relatório ainda. Crie o primeiro acima — o modelo mensal já vem
            com tabela por categoria, gráfico e lista de chamados.
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Título</th>
                  <th>Situação</th>
                  <th>Recorte</th>
                  <th>Captura</th>
                  <th>Atualizado</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <Link href={`/reports/${report.id}`}>{report.title}</Link>
                    </td>
                    <td>
                      <span
                        className={
                          report.status === "published"
                            ? "status-badge status-badge--ok"
                            : "status-badge"
                        }
                      >
                        {report.status === "published"
                          ? `Publicado · v${report.version}`
                          : "Rascunho"}
                      </span>
                    </td>
                    <td>
                      {report.window
                        ? `${date(report.window.from)} a ${date(report.window.to)}`
                        : "—"}
                    </td>
                    <td>{report.captureAt ? stamp(report.captureAt) : "—"}</td>
                    <td>{stamp(report.updatedAt)}</td>
                    <td className="report-row-actions">
                      <Link href={`/reports/${report.id}`}>Abrir</Link>
                      <Link href={`/reports/${report.id}/imprimir`} target="_blank">
                        Imprimir
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PanelShell>
  );
}
