import type { getAnalyticsPageController } from "../controllers/analytics-page-controller";
import { HeatmapChart, TimeSeriesChart } from "@/shared/components/charts";
import { PanelShell } from "@/shared/components/panel-shell";
import { SyncStatus } from "@/shared/components/sync-status";
const TYPE: Record<number, string> = { 1: "Incidente", 2: "Requisição" };
const ROLE: Record<string, string> = {
  assigned: "Atribuído",
  observer: "Observador",
};
const SLA: Record<string, string> = {
  overdue: "SLA estourado",
  on_time: "Dentro do prazo",
  pending: "Pendente / suspenso",
  not_configured: "Sem SLA",
  unknown: "Cálculo indisponível",
};
const GRANULARITY: Record<string, string> = {
  day: "Dia",
  week: "Semana",
  month: "Mês",
};
const COLORS = {
  opened: "#1f6f5c",
  solved: "#7a9e7e",
  backlog: "#b07a3c",
  reference: "#a0563b",
};
const formatDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};
const formatNumber = (value: number) =>
  new Intl.NumberFormat("pt-BR").format(value);
const formatDays = (value: number) =>
  `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value)} d`;
export function AnalyticsPage({
  data,
}: {
  data: Awaited<ReturnType<typeof getAnalyticsPageController>>;
}) {
  const labels = data.buckets.map((bucket) => bucket.label);
  const captured = Boolean(data.sync?.succeededAt);
  const value = (number: number | null, format = formatNumber) =>
    !captured ? "—" : number === null ? "—" : format(number);
  const cards: [string, string, string][] = [
    [
      "Chamados abertos",
      value(data.totals.opened),
      `Abertos no recorte de ${formatDate(data.from)} a ${formatDate(data.to)}`,
    ],
    [
      "Encerrados",
      value(data.totals.solved),
      "Solucionados ou fechados no recorte",
    ],
    [
      "Backlog atual",
      value(data.totals.backlog),
      "Aberturas menos encerramentos pelas datas; pode divergir da contagem por situação",
    ],
    [
      "Tempo de solução p50",
      value(data.totals.p50, formatDays),
      "Metade dos encerrados resolveu em até esse prazo",
    ],
    [
      "Tempo de solução p90",
      value(data.totals.p90, formatDays),
      "90% dos encerrados resolveram em até esse prazo",
    ],
    [
      "Dias úteis no recorte",
      value(data.totals.businessDays),
      "Segunda a sexta; feriados não são descontados",
    ],
  ];
  return (
    <PanelShell
      title="Análises dos chamados"
      active="analytics"
      userName={data.userName}
      canReports={data.canReports}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">TENDÊNCIAS E VOLUME</p>
          <h1>Análises dos chamados</h1>
        </div>
      </div>
      <p className="page-introduction">
        Grupo {data.groupName}. Aberturas e encerramentos são contados pela data
        do próprio evento dentro do recorte; o backlog acumula todo o histórico
        da captura. O painel é um retrato datado: chamados removidos no GLPI não
        aparecem no passado, e a rampa de adoção do sistema aparece como
        crescimento.
      </p>
      <SyncStatus sync={data.sync} source="GLPI" />
      <form action="/analytics" className="ticket-filters analytics-filters">
        <div>
          <label htmlFor="analytics-granularity">Granularidade</label>
          <select
            id="analytics-granularity"
            name="granularity"
            defaultValue={data.filters.granularity}
          >
            {Object.entries(GRANULARITY).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="analytics-from">De</label>
          <input
            id="analytics-from"
            type="date"
            name="openedFrom"
            defaultValue={data.filters.openedFrom ?? data.from}
          />
        </div>
        <div>
          <label htmlFor="analytics-to">Até</label>
          <input
            id="analytics-to"
            type="date"
            name="openedTo"
            defaultValue={data.filters.openedTo ?? data.to}
          />
        </div>
        <div>
          <label htmlFor="analytics-role">Papel do DSI</label>
          <select
            id="analytics-role"
            name="role"
            defaultValue={data.filters.role[0] ?? ""}
          >
            <option value="">Atribuído ou observador</option>
            {Object.entries(ROLE).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="analytics-type">Tipo</label>
          <select
            id="analytics-type"
            name="type"
            defaultValue={
              data.filters.type.length ? String(data.filters.type[0]) : ""
            }
          >
            <option value="">Todos</option>
            {Object.entries(TYPE).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="analytics-sla">SLA</label>
          <select
            id="analytics-sla"
            name="sla"
            defaultValue={data.filters.sla[0] ?? ""}
          >
            <option value="">Todos</option>
            {Object.entries(SLA).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="analytics-category">Categoria</label>
          <select
            id="analytics-category"
            name="category"
            defaultValue={data.filters.category[0] ?? ""}
          >
            <option value="">Todas</option>
            {data.categoryOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">Atualizar</button>
      </form>
      <div className="metric-grid ticket-metrics">
        {cards.map(([label, number, help]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{number}</strong>
            <small>{help}</small>
          </article>
        ))}
      </div>
      <section className="analytics-charts">
        <TimeSeriesChart
          title="Aberturas e encerramentos"
          description="Volume por período. Encerramentos usam a data de solução do GLPI."
          labels={labels}
          variant="bars"
          series={[
            { label: "Abertos", color: COLORS.opened, values: data.opened },
            { label: "Encerrados", color: COLORS.solved, values: data.solved },
          ]}
        />
        <TimeSeriesChart
          title="Backlog"
          description="Aberturas menos encerramentos acumulados até o fim de cada período."
          labels={labels}
          variant="lines"
          series={[
            {
              label: "Chamados em aberto",
              color: COLORS.backlog,
              values: data.backlog,
            },
          ]}
        />
        <TimeSeriesChart
          title="Aberturas por dia útil"
          description="Volume dividido pelos dias úteis do período. A linha tracejada é a mediana dos oito períodos anteriores."
          labels={labels}
          variant="lines"
          format={formatNumber}
          series={[
            { label: "Por dia útil", color: COLORS.opened, values: data.rate },
            {
              label: "Mediana anterior",
              color: COLORS.reference,
              values: data.reference,
              dashed: true,
            },
          ]}
        />
        <TimeSeriesChart
          title="Tempo de solução"
          description="p50 e p90 em dias, entre a abertura e a solução."
          labels={labels}
          variant="lines"
          format={formatDays}
          series={[
            { label: "p50", color: COLORS.opened, values: data.p50 },
            {
              label: "p90",
              color: COLORS.reference,
              values: data.p90,
              dashed: true,
            },
          ]}
        />
        <HeatmapChart
          title="Quando os chamados abrem"
          description="Aberturas no recorte por dia da semana e hora local de America/Sao_Paulo."
          rows={data.heatmap.rows}
          columns={data.heatmap.columns}
          matrix={data.heatmap.matrix}
          max={data.heatmap.max}
        />
      </section>

      <section className="analytics-panels">
        <article className="analytics-panel">
          <h2>Backlog por idade</h2>
          <p>
            Chamados abertos no último dia do recorte, por tempo desde a
            abertura. {formatNumber(data.aging.total)} em aberto, mediana de{" "}
            {formatDays(data.aging.median ?? 0)}, o mais antigo com{" "}
            {formatDays(data.aging.oldest ?? 0)}.
          </p>
          <BarList
            rows={data.aging.buckets.map((bucket) => ({
              key: bucket.key,
              label: bucket.label,
              count: bucket.count,
            }))}
            total={data.aging.total}
          />
        </article>

        <article className="analytics-panel">
          <h2>Conformidade de SLA</h2>
          <p>
            Chamados abertos no recorte, por desfecho de prazo.{" "}
            {data.sla.withSla
              ? `${formatPercent(data.sla.compliance)} de cumprimento entre os ${formatNumber(data.sla.withSla)} com SLA configurado.`
              : "Nenhum chamado do recorte tem SLA configurado."}
          </p>
          <BarList
            rows={data.sla.slices.map((slice) => ({
              key: slice.key,
              label: slice.label,
              count: slice.count,
            }))}
            total={data.sla.slices.reduce((sum, slice) => sum + slice.count, 0)}
          />
        </article>
      </section>

      <section className="analytics-comparison">
        <h2>Comparação com o período anterior</h2>
        <p>
          Período anterior de mesma quantidade de dias úteis:{" "}
          {formatDate(data.comparison.previous.from)} a{" "}
          {formatDate(data.comparison.previous.to)} (
          {formatNumber(data.comparison.previous.businessDays)} dias úteis).
          Comparar dias corridos engana quando um dos períodos tem feriado; e
          quando o período anterior cai no início do uso do GLPI, a diferença
          reflete rampa de adoção, não aumento real.
        </p>
        <div className="table-scroll">
          <table className="comparison-table">
            <thead>
              <tr>
                <th>Indicador</th>
                <th>Período atual</th>
                <th>Período anterior</th>
                <th>Variação</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Aberturas</td>
                <td>{formatNumber(data.comparison.current.opened)}</td>
                <td>{formatNumber(data.comparison.previous.opened)}</td>
                <td>{formatDelta(data.comparison.delta.opened)}</td>
              </tr>
              <tr>
                <td>Encerramentos</td>
                <td>{formatNumber(data.comparison.current.solved)}</td>
                <td>{formatNumber(data.comparison.previous.solved)}</td>
                <td>{formatDelta(data.comparison.delta.solved)}</td>
              </tr>
              <tr>
                <td>Aberturas por dia útil</td>
                <td>{formatRate(data.comparison.current.rate)}</td>
                <td>{formatRate(data.comparison.previous.rate)}</td>
                <td>{formatRateDelta(data.comparison.delta.rate)}</td>
              </tr>
              <tr>
                <td>p50 do tempo de solução</td>
                <td>{formatDaysNullable(data.comparison.current.p50)}</td>
                <td>{formatDaysNullable(data.comparison.previous.p50)}</td>
                <td>{formatDeltaDays(data.comparison.delta.p50)}</td>
              </tr>
              <tr>
                <td>p90 do tempo de solução</td>
                <td>{formatDaysNullable(data.comparison.current.p90)}</td>
                <td>{formatDaysNullable(data.comparison.previous.p90)}</td>
                <td>{formatDeltaDays(data.comparison.delta.p90)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="analytics-charts analytics-charts--grid">
        <TimeSeriesChart
          title="Composição por papel do DSI"
          description="Aberturas por mês, empilhadas por vínculo do chamado com a equipe."
          labels={labels}
          variant="bars"
          stacked
          height={190}
          series={toSeries(data.composition.role)}
        />
        <TimeSeriesChart
          title="Composição por prioridade"
          description="Aberturas por mês, empilhadas pela prioridade informada no GLPI."
          labels={labels}
          variant="bars"
          stacked
          height={190}
          series={toSeries(data.composition.priority)}
        />
        <TimeSeriesChart
          title="Composição por vínculo de contrato"
          description="Como cada chamado aparece na fila: manual, GLPI, fornecedor, ambíguo ou sem vínculo."
          labels={labels}
          variant="bars"
          stacked
          height={190}
          series={toSeries(data.composition.link)}
        />
        <TimeSeriesChart
          title="Requisições e incidentes"
          description="Aberturas por mês, separadas pelo tipo do chamado no GLPI."
          labels={labels}
          variant="bars"
          stacked
          height={190}
          series={toSeries(data.types)}
        />
        <TimeSeriesChart
          title="Categorias que mais abrem chamados"
          description="As seis categorias com mais aberturas no recorte; o restante fica em “Demais categorias”."
          labels={labels}
          variant="bars"
          stacked
          height={190}
          series={toSeries(data.categories)}
        />
      </section>
    </PanelShell>
  );
}

const PALETTE = [
  "#123d67",
  "#7a9e7e",
  "#b07a3c",
  "#a0563b",
  "#5b7c99",
  "#8f9e6a",
  "#c2a25a",
  "#6d7f8c",
];

function toSeries(groups: { label: string; values: number[] }[]) {
  return groups
    .filter((group) => group.values.some((value) => value > 0))
    .map((group, index) => ({
      label: group.label,
      color: PALETTE[index % PALETTE.length],
      values: group.values,
    }));
}

function BarList({
  rows,
  total,
}: {
  rows: { key: string; label: string; count: number }[];
  total: number;
}) {
  return (
    <ul className="bar-list">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="bar-list-label">{row.label}</span>
          <span className="bar-list-track" aria-hidden="true">
            <i
              style={{
                width: `${total ? Math.round((row.count / total) * 100) : 0}%`,
              }}
            />
          </span>
          <strong>{formatNumber(row.count)}</strong>
        </li>
      ))}
    </ul>
  );
}

const formatDaysNullable = (value: number | null) =>
  value === null ? "—" : formatDays(value);

const formatRate = (value: number | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(
        value,
      );

const formatRateDelta = (value: number | null) => {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const magnitude = new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 1,
  }).format(Math.abs(value));
  return `${sign}${magnitude}`;
};

const formatPercent = (value: number | null) =>
  value === null
    ? "—"
    : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value * 100)}%`;

const formatDelta = (value: number | null) => {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(value))}`;
};

const formatDeltaDays = (value: number | null) => {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Math.abs(value))} d`;
};
