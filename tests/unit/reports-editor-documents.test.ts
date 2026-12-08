import { expect, test } from "bun:test";
import type { ReportSnapshot } from "../../src/modules/reports/models/report-types";
import {
  readReportDocument,
  type ReportDocument,
} from "../../src/modules/reports/services/report-document";
import { renderReportHtml } from "../../src/modules/reports/services/report-render";

const snapshot: ReportSnapshot = {
  generatedAt: "2026-12-01T10:00:00.000Z",
  captureAt: "2026-12-01T09:00:00.000Z",
  window: { from: "2026-11-01", to: "2026-11-30" },
  totals: {
    tickets: 0,
    opened: 0,
    solved: 0,
    backlog: 0,
    p50: null,
    p90: null,
    businessDays: 0,
    slaOverdue: 0,
  },
  categories: [],
  series: { labels: [], opened: [], solved: [], backlog: [] },
  tickets: [],
  options: { categories: [] },
};

/**
 * Documento no formato exato do `editor.getJSON()`: o ProseMirror emite todos
 * os atributos declarados, com `null` no valor padrão.
 */
const editorDocument = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Resumo" }],
    },
    { type: "dataBlock", attrs: { kind: "stats", title: null, limit: null } },
    {
      type: "dataBlock",
      attrs: { kind: "chart", title: "Evolução", limit: null },
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Veja " },
        {
          type: "text",
          text: "o portal",
          marks: [
            {
              type: "link",
              attrs: {
                href: "https://pindamonhangaba.sp.gov.br",
                target: "_blank",
                rel: "noopener noreferrer",
              },
            },
            { type: "bold" },
          ],
        },
        { type: "text", text: " e o " },
        { type: "text", text: "sublinhado", marks: [{ type: "underline" }] },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "primeiro" }],
            },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "aninhado" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "nota" }] },
      ],
    },
    {
      type: "codeBlock",
      attrs: { language: null },
      content: [{ type: "text", text: "SELECT 1" }],
    },
    { type: "horizontalRule" },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableHeader",
              attrs: { colspan: 2, rowspan: 1, colwidth: null },
              content: [
                { type: "paragraph", content: [{ type: "text", text: "A" }] },
              ],
            },
            {
              type: "tableCell",
              attrs: { colspan: null, rowspan: null, colwidth: null },
              content: [
                { type: "paragraph", content: [{ type: "text", text: "B" }] },
              ],
            },
          ],
        },
      ],
    },
    { type: "horizontalRule", attrs: null },
  ],
};

test("documento do editor é aceito e normalizado sem null", () => {
  const result = readReportDocument(editorDocument);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const json = JSON.stringify(result.document);
  expect(json).not.toContain("null");
  const block = result.document.content.find(
    (node) => node.type === "dataBlock",
  );
  expect(block && "attrs" in block ? block.attrs : null).toEqual({
    kind: "stats",
  });
});

test("render aceita link, citação, código, régua e lista aninhada", () => {
  const parsed = readReportDocument(editorDocument);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  const html = renderReportHtml(parsed.document as ReportDocument, snapshot);

  expect(html).toContain('<a href="https://pindamonhangaba.sp.gov.br"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain("<strong><a href=");
  expect(html).toContain("<u>sublinhado</u>");
  expect(html).toContain("<blockquote>");
  expect(html).toContain(
    '<pre class="report-code"><code>SELECT 1</code></pre>',
  );
  expect(html).toContain("<hr />");
  expect(html).toContain("<ul><li><p>primeiro</p>");
  expect(html).toContain("<li><p>aninhado</p></li>");
  expect(html).toContain('colspan="2"');
});

test("link perigoso e nó desconhecido são recusados com motivo", () => {
  const bad = readReportDocument({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "x",
            marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
          },
        ],
      },
    ],
  });
  expect(bad.ok).toBe(false);
  if (!bad.ok) expect(bad.reason).toContain("javascript:");

  const unknown = readReportDocument({
    type: "doc",
    content: [{ type: "iframe" }],
  });
  expect(unknown.ok).toBe(false);
  if (!unknown.ok) expect(unknown.reason).toContain("iframe");
});

test("attributos de imagem remota continuam recusados", () => {
  const result = readReportDocument({
    type: "doc",
    content: [
      {
        type: "image",
        attrs: {
          src: "https://rastreio.test/pixel.png",
          alt: null,
          title: null,
          width: null,
        },
      },
    ],
  });
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.reason).toContain("imagem");
});
