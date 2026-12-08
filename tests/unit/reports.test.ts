import { expect, test } from "bun:test";
import { ticketFixture } from "../fixtures/integration-data";
import { buildTicketRows } from "../../src/modules/tickets/services/ticket-rows";
import {
  emptyReportDocument,
  monthlyReportTemplate,
  parseReportDocument,
  reportDocumentText,
} from "../../src/modules/reports/services/report-document";
import { buildReportSnapshot } from "../../src/modules/reports/services/report-data";
import {
  hashReportHtml,
  renderReportHtml,
} from "../../src/modules/reports/services/report-render";

const rows = buildTicketRows(
  [
    ticketFixture({
      sourceId: 71,
      category: { id: 1, path: "FORNECEDORES > EMBRAS" },
      openedAt: "2026-01-10T12:00:00Z",
      updatedAt: "2026-01-10T12:00:00Z",
      solvedAt: null,
      status: 2,
    }),
    ticketFixture({
      sourceId: 72,
      category: { id: 1, path: "FORNECEDORES > EMBRAS" },
      openedAt: "2026-02-05T12:00:00Z",
      updatedAt: "2026-02-10T12:00:00Z",
      solvedAt: "2026-02-10T12:00:00Z",
      status: 6,
    }),
    ticketFixture({
      sourceId: 73,
      category: { id: 2, path: "GOVE DIGITAL" },
      openedAt: "2025-12-20T12:00:00Z",
      updatedAt: "2026-01-15T12:00:00Z",
      solvedAt: "2026-01-15T12:00:00Z",
      status: 6,
    }),
  ],
  [],
  [],
  "2026-03-01",
);

const window = { from: "2026-01-01", to: "2026-02-28" };
const snapshot = buildReportSnapshot(rows, {
  window,
  captureAt: "2026-03-01T10:00:00.000Z",
  now: new Date("2026-03-01T12:00:00Z"),
});

test("modelo mensal é um documento válido e traz os quatro blocos de dados", () => {
  const document = monthlyReportTemplate({
    monthLabel: "fevereiro de 2026",
    window,
  });
  expect(parseReportDocument(document)).not.toBeNull();
  const text = reportDocumentText(document);
  expect(text).toContain("fevereiro de 2026");
  expect(text).toContain("Atendimentos por categoria");
});

test("allowlist recusa nós e atributos fora do contrato", () => {
  expect(parseReportDocument(emptyReportDocument())).not.toBeNull();
  // Nó desconhecido
  expect(
    parseReportDocument({ type: "doc", content: [{ type: "iframe" }] }),
  ).toBeNull();
  // Nível de título fora de 1–6
  expect(
    parseReportDocument({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 7 },
          content: [{ type: "text", text: "x" }],
        },
      ],
    }),
  ).toBeNull();
  // Imagem remota: rastreamento e conteúdo externo ficam de fora
  expect(
    parseReportDocument({
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "https://exemplo.test/a.png", alt: "a" },
        },
      ],
    }),
  ).toBeNull();
  // Data URL de PNG é aceita
  expect(
    parseReportDocument({
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
            alt: "a",
          },
        },
      ],
    }),
  ).not.toBeNull();
});

test("snapshot conta aberturas, encerramentos e backlog pela data do evento", () => {
  expect(snapshot.totals.opened).toBe(2);
  expect(snapshot.totals.solved).toBe(2);
  // O chamado 73 foi aberto antes da janela e conta no backlog histórico.
  expect(snapshot.totals.backlog).toBe(1);
  expect(snapshot.series.labels).toEqual(["jan/26", "fev/26"]);
  expect(snapshot.series.opened).toEqual([1, 1]);
  expect(snapshot.series.solved).toEqual([1, 1]);

  const emb = snapshot.categories.find(
    (row) => row.path === "FORNECEDORES > EMBRAS",
  );
  expect(emb?.opened).toBe(2);
  expect(emb?.solved).toBe(1);
  expect(emb?.backlog).toBe(1);
  expect(emb?.p50).toBe(5);
  const gove = snapshot.categories.find((row) => row.path === "GOVE DIGITAL");
  expect(gove?.opened).toBe(0);
  expect(gove?.solved).toBe(1);
});

test("render produz HTML com timbre semântico e blocos de dados", () => {
  const document = monthlyReportTemplate({
    monthLabel: "jan–fev de 2026",
    window,
  });
  const html = renderReportHtml(document, snapshot);
  expect(html).toContain("<h1>Relatório de chamados — jan–fev de 2026</h1>");
  expect(html).toContain("<h2>Atendimentos por categoria</h2>");
  expect(html).toContain("Chamados abertos");
  expect(html).toContain("FORNECEDORES &gt; EMBRAS");
  expect(html).toContain("Abertos");
  expect(html).toContain("#71");
});

test("texto autoral é escapado e script colado não passa", () => {
  const html = renderReportHtml(
    {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "<script>alert(1)</script>" },
            { type: "text", text: "negrito", marks: [{ type: "bold" }] },
          ],
        },
      ],
    },
    snapshot,
  );
  expect(html).not.toContain("<script");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("<strong>negrito</strong>");
});

test("bloco de dados fica na posição em que foi inserido", () => {
  // Regressão: os blocos eram empilhados no topo e o texto da seção saía todo
  // depois deles, na prévia e no PDF.
  const document = parseReportDocument({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Antes do bloco" }],
      },
      { type: "dataBlock", attrs: { kind: "stats", title: null, limit: null } },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Depois do bloco" }],
      },
    ],
  });
  expect(document).not.toBeNull();
  const html = renderReportHtml(document!, snapshot);
  const antes = html.indexOf("Antes do bloco");
  const bloco = html.indexOf("report-stats");
  const depois = html.indexOf("Depois do bloco");
  expect(antes).toBeGreaterThanOrEqual(0);
  expect(bloco).toBeGreaterThan(antes);
  expect(depois).toBeGreaterThan(bloco);
});

test("hash identifica o conteúdo publicado", () => {
  const document = monthlyReportTemplate({ monthLabel: "jan–fev", window });
  const first = renderReportHtml(document, snapshot);
  const second = renderReportHtml(document, snapshot);
  expect(hashReportHtml(first)).toBe(hashReportHtml(second));
  expect(hashReportHtml(first)).toHaveLength(64);

  const changed = renderReportHtml(document, {
    ...snapshot,
    totals: { ...snapshot.totals, opened: snapshot.totals.opened + 1 },
  });
  expect(hashReportHtml(changed)).not.toBe(hashReportHtml(first));
});
