import type { ReportSnapshot } from "../models/report-types";
import { PrintButton } from "./print-button";

export function ReportPrint({
  data,
}: {
  data: {
    title: string;
    html: string;
    hash: string;
    version: number;
    publishedAt: string | null;
    snapshot: ReportSnapshot;
    isDraft: boolean;
  };
}) {
  const captureLabel = data.snapshot.captureAt
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(new Date(data.snapshot.captureAt))
    : "sem captura registrada";

  return (
    <div className="report-print-page">
      <div className="report-print-toolbar">
        <div>
          <p>
            {data.isDraft
              ? "Prévia do rascunho — não publicada. O PDF gerado aqui não é uma versão oficial."
              : `Versão ${data.version} publicada em ${data.publishedAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(data.publishedAt)) : "—"}.`}
          </p>
          <p className="report-print-hint">
            No diálogo de impressão, escolha A4 e <strong>desligue “Cabeçalhos e
            rodapés”</strong> — senão o navegador acrescenta URL e data sobre o timbre.
          </p>
        </div>
        <PrintButton />
      </div>

      {/*
        O timbre vai em `thead` e o rodapé em `tfoot`: é a construção que o
        Chrome repete em todas as páginas impressas. `position: fixed` foi
        testado e NÃO repete — a segunda página saía sem cabeçalho.
      */}
      <article className="report-sheet">
        <table className="report-frame">
          <thead>
            <tr>
              <td>
                <header className="report-sheet-header">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="report-brand"
                    src="/brand/prefeitura-pindamonhangaba.svg"
                    alt="Prefeitura Municipal de Pindamonhangaba"
                  />
                  <div className="report-secretariat">
                    <strong>
                      Secretaria de Tecnologia, Inovação e Projetos
                    </strong>
                    <span>Departamento de Sistemas de Informação</span>
                  </div>
                </header>
              </td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div
                  className="report-body"
                  // Conteúdo sanitizado por allowlist em report-render.ts antes de chegar aqui.
                  dangerouslySetInnerHTML={{ __html: data.html }}
                />
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>
                <footer className="report-sheet-footer">
                  <span>
                    DSI Panel · dados da captura de {captureLabel} · recorte{" "}
                    {data.snapshot.window.from.split("-").reverse().join("/")} a{" "}
                    {data.snapshot.window.to.split("-").reverse().join("/")}
                  </span>
                  <span>
                    {data.isDraft
                      ? "prévia"
                      : `v${data.version} · ${data.hash.slice(0, 12)}`}
                  </span>
                </footer>
              </td>
            </tr>
          </tfoot>
        </table>
      </article>
    </div>
  );
}
