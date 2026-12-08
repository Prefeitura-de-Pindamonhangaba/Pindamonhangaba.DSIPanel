import { createHash } from "node:crypto";
import sanitizeHtml from "sanitize-html";
import { scaleFor } from "@/shared/components/charts";
import type { ReportSnapshot } from "../models/report-types";
import type {
  ReportDocument,
  ReportInline,
  ReportMark,
  ReportNode,
} from "./report-document";

const STATUS_LABELS: Record<number, string> = {
  1: "Novo",
  2: "Atribuído",
  3: "Planejado",
  4: "Pendente",
  5: "Solucionado",
  6: "Fechado",
};

const SLA_LABELS: Record<string, string> = {
  overdue: "Estourado",
  on_time: "No prazo",
  pending: "Pendente",
  not_configured: "Sem SLA",
  unknown: "Indisponível",
};

const number = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const decimal = (value: number | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(
        value,
      );
const date = (value: string | null) => {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};

function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function markTag(mark: ReportMark) {
  switch (mark.type) {
    case "bold":
      return { open: "<strong>", close: "</strong>" };
    case "italic":
      return { open: "<em>", close: "</em>" };
    case "underline":
      return { open: "<u>", close: "</u>" };
    case "strike":
      return { open: "<s>", close: "</s>" };
    case "code":
      return { open: "<code>", close: "</code>" };
    case "link": {
      const href = escapeText(mark.attrs?.href ?? "");
      if (!href) return null;
      const target = mark.attrs?.target
        ? ` target="${escapeText(mark.attrs.target)}"`
        : "";
      const rel = escapeText(mark.attrs?.rel ?? "noopener noreferrer");
      return {
        open: `<a href="${href}" rel="${rel}"${target}>`,
        close: "</a>",
      };
    }
    default:
      return null;
  }
}

function renderInline(nodes: ReportInline[] | undefined) {
  if (!nodes) return "";
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "<br>";
      const text = escapeText(node.text);
      // Ordem fixa: link por fora, para não gerar marcação cruzada inválida.
      const order: ReportMark["type"][] = [
        "link",
        "bold",
        "italic",
        "underline",
        "strike",
        "code",
      ];
      const marks = node.marks ?? [];
      return order.reduce((acc, type) => {
        const mark = marks.find((item) => item.type === type);
        if (!mark) return acc;
        const tag = markTag(mark);
        return tag ? `${tag.open}${acc}${tag.close}` : acc;
      }, text);
    })
    .join("");
}

/** HTML autoral: passa pela sanitização por allowlist logo depois. */
function renderAuthored(nodes: ReportNode[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "heading":
        parts.push(
          `<h${node.attrs.level}>${renderInline(node.content)}</h${node.attrs.level}>`,
        );
        break;
      case "paragraph":
        parts.push(`<p>${renderInline(node.content) || "&nbsp;"}</p>`);
        break;
      case "bulletList":
      case "orderedList": {
        const tag = node.type === "bulletList" ? "ul" : "ol";
        const items = node.content
          .map((item) => {
            if (item.type !== "listItem") return "";
            return `<li>${renderAuthored(item.content)}</li>`;
          })
          .join("");
        parts.push(`<${tag}>${items}</${tag}>`);
        break;
      }
      case "blockquote":
        parts.push(`<blockquote>${renderAuthored(node.content)}</blockquote>`);
        break;
      case "codeBlock":
        parts.push(
          `<pre class="report-code"><code>${escapeText(
            node.content?.map((child) => child.text).join("") ?? "",
          )}</code></pre>`,
        );
        break;
      case "horizontalRule":
        parts.push("<hr>");
        break;
      case "table": {
        const rows = node.content
          .map((row) => {
            if (row.type !== "tableRow") return "";
            const cells = row.content
              .map((cell) => {
                if (cell.type !== "tableCell" && cell.type !== "tableHeader")
                  return "";
                const tag = cell.type === "tableHeader" ? "th" : "td";
                const attrs = [
                  cell.attrs?.colspan ? ` colspan="${cell.attrs.colspan}"` : "",
                  cell.attrs?.rowspan ? ` rowspan="${cell.attrs.rowspan}"` : "",
                ].join("");
                return `<${tag}${attrs}>${renderAuthored(cell.content)}</${tag}>`;
              })
              .join("");
            return `<tr>${cells}</tr>`;
          })
          .join("");
        parts.push(`<table>${rows}</table>`);
        break;
      }
      case "image": {
        const width = node.attrs.width ?? 100;
        parts.push(
          `<figure class="report-image"><img src="${escapeText(
            node.attrs.src,
          )}" alt="${escapeText(node.attrs.alt ?? "")}" style="width:${width}%">${
            node.attrs.title
              ? `<figcaption>${escapeText(node.attrs.title)}</figcaption>`
              : ""
          }</figure>`,
        );
        break;
      }
      case "pageBreak":
        parts.push(`<div class="report-page-break"></div>`);
        break;
      default:
        break;
    }
  }
  return parts.join("\n");
}

/**
 * Gráfico de barras em SVG gerado como texto: o servidor de relatórios não pode
 * importar `react-dom/server` dentro do grafo de Server Components.
 */
function barChart(input: {
  title: string;
  description: string;
  labels: string[];
  series: { label: string; color: string; values: number[] }[];
}) {
  const width = 760;
  const height = 210;
  const padding = { top: 14, right: 10, bottom: 26, left: 46 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const max = Math.max(1, ...input.series.flatMap((item) => item.values));
  const { axisMax, ticks } = scaleFor(max);
  const toY = (value: number) =>
    padding.top + innerH - (value / axisMax) * innerH;
  const band = innerW / Math.max(1, input.labels.length);
  // Barra limitada: com um único mês o balde ocupa a largura toda e a barra
  // ficaria do tamanho do gráfico.
  const barWidth = Math.min(
    26,
    Math.max(2, (band * 0.66) / input.series.length),
  );
  const labelEvery = Math.ceil(input.labels.length / 10);

  const grid = ticks
    .map(
      (tick) =>
        `<line class="chart-grid" x1="${padding.left}" y1="${toY(tick).toFixed(1)}" x2="${width - padding.right}" y2="${toY(tick).toFixed(1)}"></line><text class="chart-axis" x="${padding.left - 6}" y="${(toY(tick) + 3).toFixed(1)}" text-anchor="end">${number(tick)}</text>`,
    )
    .join("");

  const bars = input.labels
    .map((label, index) => {
      const groupX = padding.left + band * index;
      const barsHtml = input.series
        .map((item, seriesIndex) => {
          const value = item.values[index] ?? 0;
          const y = toY(value);
          const x =
            groupX +
            band +
            (seriesIndex - input.series.length / 2) * barWidth -
            barWidth / 2;
          return `<rect x="${(x + barWidth * 0.08).toFixed(1)}" y="${y.toFixed(1)}" width="${(barWidth * 0.84).toFixed(1)}" height="${Math.max(0, toY(0) - y).toFixed(1)}" fill="${item.color}"><title>${escapeText(label)} · ${escapeText(item.label)}: ${number(value)}</title></rect>`;
        })
        .join("");
      const text =
        index % labelEvery === 0
          ? `<text class="chart-axis" x="${(groupX + band / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${escapeText(label)}</text>`
          : "";
      return barsHtml + text;
    })
    .join("");

  const legend = input.series
    .map(
      (item) =>
        `<span><i style="background:${item.color}"></i>${escapeText(item.label)}</span>`,
    )
    .join("");

  return `<figure class="chart report-chart"><figcaption><h4>${escapeText(
    input.title,
  )}</h4><p>${escapeText(
    input.description,
  )}</p></figcaption><div class="chart-legend">${legend}</div><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeText(
    input.title,
  )}">${grid}${bars}</svg></figure>`;
}

/**
 * Blocos de dados: gerados pelo próprio sistema a partir do snapshot, por isso
 * não passam pelo sanitizador — todo texto interpolado aqui é escapado.
 */
function renderDataBlock(
  node: Extract<ReportNode, { type: "dataBlock" }>,
  snapshot: ReportSnapshot,
) {
  const { kind, title, limit } = node.attrs;
  if (kind === "stats") {
    const cards: [string, string][] = [
      ["Chamados abertos", number(snapshot.totals.opened)],
      ["Chamados encerrados", number(snapshot.totals.solved)],
      ["Backlog ao fim do período", number(snapshot.totals.backlog)],
      ["Tempo mediano de solução", `${decimal(snapshot.totals.p50)} d`],
      ["Tempo em 90% dos casos", `${decimal(snapshot.totals.p90)} d`],
      ["Dias úteis no período", number(snapshot.totals.businessDays)],
      ["Abertos com SLA estourado", number(snapshot.totals.slaOverdue)],
      ["Categorias com movimento", number(snapshot.categories.length)],
    ];
    return `<div class="report-block"><div class="report-stats">${cards
      .map(
        ([label, value]) =>
          `<div class="report-stat"><span>${escapeText(label)}</span><strong>${value}</strong></div>`,
      )
      .join("")}</div></div>`;
  }

  if (kind === "categoryTable") {
    const rows = snapshot.categories.slice(0, limit ?? 20);
    const body = rows
      .map(
        (row) =>
          `<tr><td>${escapeText(row.path)}</td><td class="num">${number(row.opened)}</td><td class="num">${number(row.solved)}</td><td class="num">${number(row.backlog)}</td><td class="num">${decimal(row.p50)}</td><td class="num">${number(row.slaOverdue)}</td></tr>`,
      )
      .join("");
    return `<div class="report-block"><table class="report-table"><thead><tr><th>Categoria</th><th class="num">Abertos</th><th class="num">Encerrados</th><th class="num">Backlog</th><th class="num">Mediana (d)</th><th class="num">SLA estourado</th></tr></thead><tbody>${body}</tbody></table>${
      title ? `<p class="report-note">${escapeText(title)}</p>` : ""
    }</div>`;
  }

  if (kind === "chart") {
    return `<div class="report-block report-chart">${barChart({
      title: title ?? "Aberturas e encerramentos no período",
      description:
        "Volume por mês. O mês corrente e o primeiro do recorte podem estar incompletos.",
      labels: snapshot.series.labels,
      series: [
        { label: "Abertos", color: "#123d67", values: snapshot.series.opened },
        {
          label: "Encerrados",
          color: "#7a9e7e",
          values: snapshot.series.solved,
        },
      ],
    })}</div>`;
  }

  const rows = snapshot.tickets.slice(0, limit ?? 40);
  const body = rows
    .map(
      (row) =>
        `<tr><td>#${row.number}</td><td>${escapeText(row.category ?? "—")}</td><td>${row.type === 1 ? "Requisição" : row.type === 2 ? "Incidente" : "—"}</td><td>${date(row.openedAt)}</td><td>${date(row.solvedAt)}</td><td>${STATUS_LABELS[row.status] ?? String(row.status)}</td><td>${SLA_LABELS[row.slaState] ?? "—"}</td></tr>`,
    )
    .join("");
  return `<div class="report-block"><table class="report-table report-table--tickets"><thead><tr><th>Chamado</th><th>Categoria</th><th>Tipo</th><th>Abertura</th><th>Encerramento</th><th>Situação</th><th>SLA</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "blockquote",
    "pre",
    "hr",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "strong",
    "em",
    "u",
    "code",
    "s",
    "br",
    "a",
    "figure",
    "figcaption",
    "img",
    "div",
  ],
  allowedAttributes: {
    img: ["src", "alt", "title", "style"],
    a: ["href", "target", "rel"],
    div: ["class"],
    figure: ["class"],
    pre: ["class"],
    th: ["class", "colspan", "rowspan"],
    td: ["class", "colspan", "rowspan"],
    table: ["class"],
    p: ["class"],
  },
  allowedClasses: {
    div: ["report-page-break"],
    figure: ["report-image"],
    pre: ["report-code"],
    table: ["report-table", "report-table--tickets"],
    th: ["num"],
    td: ["num"],
    p: ["report-note"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["data"] },
  // Sem atributos de evento: o sanitizador já os remove por allowlist.
  disallowedTagsMode: "discard",
};

/**
 * Converte o documento em HTML de leitura/impressão.
 * Texto autoral é sanitizado; blocos de dados vêm do snapshot.
 */
export function renderReportHtml(
  document: ReportDocument,
  snapshot: ReportSnapshot,
) {
  const segments: string[] = [];
  let authored: ReportNode[] = [];
  const flush = () => {
    if (!authored.length) return;
    segments.push(sanitizeHtml(renderAuthored(authored), sanitizeOptions));
    authored = [];
  };
  for (const node of document.content) {
    if (node.type === "dataBlock") {
      // O texto pendente tem de ir para a saída antes do bloco; sem isso o
      // bloco sobe para o topo e o texto da seção aparece depois dele.
      flush();
      segments.push(renderDataBlock(node, snapshot));
      continue;
    }
    authored.push(node);
    if (node.type === "pageBreak") {
      flush();
    }
  }
  flush();
  return segments.filter(Boolean).join("\n");
}

export function hashReportHtml(html: string) {
  return createHash("sha256").update(html, "utf8").digest("hex");
}
