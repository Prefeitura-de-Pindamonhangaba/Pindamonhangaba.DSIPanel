import type { ReactNode } from "react";

export interface ChartSeries {
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

const WIDTH = 760;
const PADDING = { top: 12, right: 16, bottom: 28, left: 52 };

/**
 * Escala do eixo Y com passo "redondo" e topo sempre acima do maior valor:
 * sem isso a linha sai da área do gráfico quando o máximo não é inteiro.
 */
export function scaleFor(max: number) {
  if (!Number.isFinite(max) || max <= 0)
    return { axisMax: 1, ticks: [0, 0.5, 1] };
  const rough = max / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / magnitude;
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) *
    magnitude;
  const axisMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= axisMax + step / 1000; value += step)
    ticks.push(Number(value.toFixed(6)));
  return { axisMax, ticks };
}

function axisLabel(value: number, format?: (value: number) => string) {
  if (format) return format(value);
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
    value,
  );
}

function DataTable({
  labels,
  series,
  format,
}: {
  labels: string[];
  series: ChartSeries[];
  format?: (value: number) => string;
}) {
  return (
    <details className="chart-data">
      <summary>Ver dados</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Período</th>
              {series.map((item) => (
                <th key={item.label}>{item.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, index) => (
              <tr key={`${label}-${index}`}>
                <td>{label}</td>
                {series.map((item) => {
                  const value = item.values[index];
                  return (
                    <td key={item.label}>
                      {value === null ? "—" : axisLabel(value, format)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * Série temporal em SVG, gerada no servidor: sem dependência visual e sem
 * JavaScript no cliente. Cada gráfico traz a tabela de dados equivalente.
 */
export function TimeSeriesChart({
  title,
  description,
  labels,
  series,
  variant,
  height = 220,
  format,
  stacked = false,
}: {
  title: string;
  description?: ReactNode;
  labels: string[];
  series: ChartSeries[];
  variant: "bars" | "lines";
  height?: number;
  format?: (value: number) => string;
  /** Barras empilhadas: uma coluna por período, não uma por série. */
  stacked?: boolean;
}) {
  const innerW = WIDTH - PADDING.left - PADDING.right;
  const innerH = height - PADDING.top - PADDING.bottom;
  // Empilhado: o eixo tem de caber a soma por período, não o maior valor solto.
  const max = stacked
    ? Math.max(
        1,
        ...labels.map((_, index) =>
          series.reduce((sum, item) => sum + (item.values[index] ?? 0), 0),
        ),
      )
    : Math.max(
        1,
        ...series.flatMap((item) =>
          item.values.map((value) => (value === null ? 0 : value)),
        ),
      );
  const { axisMax: yMax, ticks: yTicks } = scaleFor(max);
  const toY = (value: number) => PADDING.top + innerH - (value / yMax) * innerH;
  const band = innerW / Math.max(1, labels.length);
  const toX = (index: number) =>
    labels.length === 1
      ? PADDING.left + innerW / 2
      : PADDING.left + (index / (labels.length - 1)) * innerW;
  const tickEvery = Math.max(1, Math.ceil(labels.length / 8));
  const barWidth =
    variant === "bars"
      ? (band * (stacked ? 0.62 : 0.72)) / (stacked ? 1 : series.length)
      : 0;

  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </figcaption>
      <div className="chart-legend">
        {series.map((item) => (
          <span key={item.label}>
            <i style={{ background: item.color }} aria-hidden="true" />
            {item.label}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`${title}. ${series.map((item) => item.label).join(", ")}.`}
      >
        {yTicks.map((value) => (
          <g key={value}>
            <line
              className="chart-grid"
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={toY(value)}
              y2={toY(value)}
            />
            <text
              className="chart-axis"
              x={PADDING.left - 8}
              y={toY(value) + 4}
            >
              {axisLabel(value, format)}
            </text>
          </g>
        ))}
        {labels.map((label, index) =>
          index % tickEvery === 0 ? (
            <text
              key={`${label}-${index}`}
              className="chart-axis"
              x={
                variant === "bars"
                  ? PADDING.left + band * (index + 0.5)
                  : toX(index)
              }
              y={height - 8}
              textAnchor="middle"
            >
              {label}
            </text>
          ) : null,
        )}
        {variant === "bars"
          ? labels.flatMap((_, index) => {
              let base = 0;
              return series.map((item) => {
                const value = item.values[index];
                if (value === null || value <= 0) return null;
                // Só o gráfico empilhado acumula; nas barras agrupadas todas
                // partem da linha de base, senão a segunda série flutua.
                const start = stacked ? base : 0;
                if (stacked) base += value;
                const x = stacked
                  ? PADDING.left + band * index + band * 0.19
                  : PADDING.left +
                    band * index +
                    band * 0.14 +
                    series.indexOf(item) * barWidth;
                const top = toY(start + value);
                const bottom = toY(start);
                return (
                  <rect
                    key={`${item.label}-${index}`}
                    x={x}
                    y={top}
                    width={barWidth}
                    height={Math.max(1, bottom - top)}
                    fill={item.color}
                  >
                    <title>{`${labels[index]} · ${item.label}: ${axisLabel(value, format)}`}</title>
                  </rect>
                );
              });
            })
          : series.map((item) => {
              const segments: string[] = [];
              let current: string[] = [];
              item.values.forEach((value, index) => {
                if (value === null) {
                  if (current.length) segments.push(current.join(" "));
                  current = [];
                  return;
                }
                current.push(
                  `${current.length ? "L" : "M"}${toX(index)} ${toY(value)}`,
                );
              });
              if (current.length) segments.push(current.join(" "));
              return (
                <g key={item.label}>
                  {segments.map((path, position) => (
                    <path
                      key={position}
                      d={path}
                      fill="none"
                      stroke={item.color}
                      strokeWidth={item.dashed ? 1.5 : 2}
                      strokeDasharray={item.dashed ? "5 4" : undefined}
                      strokeLinecap="round"
                    />
                  ))}
                </g>
              );
            })}
      </svg>
      <DataTable labels={labels} series={series} format={format} />
    </figure>
  );
}

/** Mapa de calor semana × hora, também em SVG no servidor. */
export function HeatmapChart({
  title,
  description,
  rows,
  columns,
  matrix,
  max,
}: {
  title: string;
  description?: ReactNode;
  rows: string[];
  columns: string[];
  matrix: number[][];
  max: number;
}) {
  const cell = 26;
  const rowLabel = 44;
  const headHeight = 22;
  const width = rowLabel + columns.length * cell + 8;
  const height = headHeight + rows.length * cell + 8;
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title}. Escala de 0 a ${max} chamados por hora.`}
      >
        {columns.map((column, index) =>
          index % 2 === 0 ? (
            <text
              key={column}
              className="chart-axis"
              x={rowLabel + index * cell + cell / 2}
              y={headHeight - 8}
              textAnchor="middle"
            >
              {column}
            </text>
          ) : null,
        )}
        {rows.map((row, rowIndex) => (
          <g key={row}>
            <text
              className="chart-axis"
              x={rowLabel - 8}
              y={headHeight + rowIndex * cell + cell / 2 + 4}
              textAnchor="end"
            >
              {row}
            </text>
            {columns.map((column, columnIndex) => {
              const value = matrix[rowIndex]?.[columnIndex] ?? 0;
              const intensity = value === 0 ? 0 : 0.18 + 0.82 * (value / max);
              return (
                <rect
                  key={column}
                  x={rowLabel + columnIndex * cell}
                  y={headHeight + rowIndex * cell}
                  width={cell - 2}
                  height={cell - 2}
                  rx={3}
                  fill={value === 0 ? "#eef3ef" : "#0f5c4a"}
                  fillOpacity={value === 0 ? 1 : intensity}
                >
                  <title>{`${row} ${column}h: ${value}`}</title>
                </rect>
              );
            })}
          </g>
        ))}
      </svg>
      <details className="chart-data">
        <summary>Ver dados</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Dia</th>
                {columns.map((column) => (
                  <th key={column}>{column}h</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={row}>
                  <td>{row}</td>
                  {columns.map((column, columnIndex) => (
                    <td key={column}>{matrix[rowIndex]?.[columnIndex] ?? 0}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
