/** Situação do relatório: rascunho editável ou versão publicada imutável. */
export type ReportStatus = "draft" | "published";

/** Recorte de dados gravado no relatório (mesmo schema dos filtros da fila). */
export interface ReportWindow {
  from: string;
  to: string;
}

/** Números congelados dos blocos de dados no momento da publicação. */
export interface ReportSnapshot {
  /** Momento em que o snapshot foi calculado. */
  generatedAt: string;
  /** Última captura do GLPI usada, quando conhecida. */
  captureAt: string | null;
  window: ReportWindow;
  totals: {
    tickets: number;
    opened: number;
    solved: number;
    backlog: number;
    p50: number | null;
    p90: number | null;
    businessDays: number;
    slaOverdue: number;
  };
  categories: {
    path: string;
    opened: number;
    solved: number;
    backlog: number;
    p50: number | null;
    slaOverdue: number;
  }[];
  series: {
    labels: string[];
    opened: number[];
    solved: number[];
    backlog: number[];
  };
  tickets: {
    number: number;
    category: string | null;
    type: number | null;
    openedAt: string;
    solvedAt: string | null;
    status: number;
    slaState: string;
  }[];
  /** Categorias e tipos presentes no recorte, para os filtros da interface. */
  options: { categories: string[] };
}

/** Item da lista de relatórios. */
export interface ReportSummary {
  id: string;
  title: string;
  status: ReportStatus;
  version: number;
  author: string;
  createdAt: string;
  updatedAt: string;
  window: ReportWindow | null;
  captureAt: string | null;
}

/** Versão publicada, sem o HTML completo. */
export interface ReportVersionSummary {
  version: number;
  publishedAt: string;
  publishedBy: string;
  hash: string;
  captureAt: string | null;
}

/** Relatório completo para a tela do editor. */
export interface ReportDetail extends ReportSummary {
  doc: unknown;
  versions: ReportVersionSummary[];
  publishedHtml: string | null;
  publishedHash: string | null;
  publishedAt: string | null;
}
