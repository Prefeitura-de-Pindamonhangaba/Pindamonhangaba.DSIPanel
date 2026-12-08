/**
 * Documento do relatório: JSON do editor restrito a uma allowlist de nós.
 *
 * A validação é estrutural, não estética: aceita tudo o que o editor (Tiptap +
 * extensões usadas) consegue produzir — inclusive os `attrs` com `null` que o
 * ProseMirror emite para valores padrão — e recusa apenas o que quebraria a
 * renderização ou a segurança (imagem remota, link com esquema perigoso,
 * profundidade ou volume absurdos).
 */
export const DATA_BLOCK_KINDS = [
  "stats",
  "categoryTable",
  "chart",
  "tickets",
] as const;

export type DataBlockKind = (typeof DATA_BLOCK_KINDS)[number];

export interface ReportMark {
  type: "bold" | "italic" | "underline" | "strike" | "code" | "link";
  attrs?: { href?: string; target?: string; rel?: string };
}

export interface ReportText {
  type: "text";
  text: string;
  marks?: ReportMark[];
}

export interface ReportHardBreak {
  type: "hardBreak";
}

export type ReportInline = ReportText | ReportHardBreak;

export type ReportNode =
  | { type: "paragraph"; content?: ReportInline[] }
  | { type: "heading"; attrs: { level: number }; content?: ReportInline[] }
  | { type: "bulletList"; content: ReportNode[] }
  | { type: "orderedList"; content: ReportNode[] }
  | { type: "listItem"; content: ReportNode[] }
  | { type: "blockquote"; content: ReportNode[] }
  | { type: "codeBlock"; attrs?: { language?: string }; content?: ReportText[] }
  | { type: "horizontalRule" }
  | { type: "table"; content: ReportNode[] }
  | { type: "tableRow"; content: ReportNode[] }
  | {
      type: "tableCell" | "tableHeader";
      attrs?: { colspan?: number; rowspan?: number };
      content: ReportNode[];
    }
  | {
      type: "image";
      attrs: { src: string; alt?: string; title?: string; width?: number };
    }
  | { type: "pageBreak" }
  | { type: "dataBlock"; attrs: { kind: DataBlockKind; title?: string; limit?: number } };

export type ReportDocument = { type: "doc"; content: ReportNode[] };

const MAX_DEPTH = 14;
const MAX_NODES = 4_000;
const MAX_TEXT = 20_000;
const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 2_600_000;
const MAX_HREF = 2_048;

const MARK_TYPES = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
]);

const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:"]);

type Check = { ok: true; node: ReportNode } | { ok: false; reason: string };

const fail = (reason: string): Check => ({ ok: false, reason });

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Strings vindas do JSON, com `null` tratado como ausente (o editor emite null). */
function optionalString(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > max ? null : trimmed;
}

function optionalInt(
  value: unknown,
  min: number,
  max: number,
): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value < min || value > max ? null : value;
}

/** A única fonte externa aceita é o brasão do próprio projeto (ou data URL). */
function checkImageSrc(src: string) {
  if (src.length > MAX_IMAGE_BYTES) return false;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)) return true;
  return /^\/brand\/[a-z0-9-]+\.(svg|png)$/i.test(src);
}

function checkMarks(input: unknown): ReportMark[] | string {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) return "marcação inválida";
  if (input.length > 6) return "marcação demais em um trecho";
  const marks: ReportMark[] = [];
  for (const raw of input) {
    const mark = asRecord(raw);
    if (!mark || typeof mark.type !== "string") return "marcação inválida";
    if (!MARK_TYPES.has(mark.type)) return `marcação "${mark.type}" não suportada`;
    if (mark.type === "link") {
      const attrs = asRecord(mark.attrs) ?? {};
      const href = optionalString(attrs.href, MAX_HREF);
      if (!href) return "link sem endereço";
      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return "endereço de link inválido";
      }
      if (!ALLOWED_SCHEMES.has(url.protocol))
        return `link com esquema "${url.protocol}" não é permitido`;
      marks.push({
        type: "link",
        attrs: {
          href,
          target: optionalString(attrs.target, 20) ?? undefined,
          rel: optionalString(attrs.rel, 60) ?? undefined,
        },
      });
      continue;
    }
    marks.push({ type: mark.type as ReportMark["type"] });
  }
  return marks;
}

function checkInline(
  raw: unknown,
  context: { nodes: number },
): ReportInline | string {
  const node = asRecord(raw);
  if (!node || typeof node.type !== "string") return "trecho de texto inválido";
  context.nodes += 1;
  if (context.nodes > MAX_NODES) return "documento grande demais";

  if (node.type === "hardBreak") return { type: "hardBreak" };
  if (node.type !== "text") return `nó "${node.type}" não pode ficar dentro de parágrafo`;
  if (typeof node.text !== "string") return "texto inválido";
  if (!node.text.length || node.text.length > MAX_TEXT) return "texto vazio ou longo demais";
  const marks = checkMarks(node.marks);
  if (typeof marks === "string") return marks;
  return {
    type: "text",
    text: node.text,
    ...(marks.length ? { marks } : {}),
  };
}

function checkContent(
  raw: unknown,
  depth: number,
  context: { nodes: number },
): ReportNode[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return "conteúdo inválido";
  const nodes: ReportNode[] = [];
  for (const item of raw) {
    const checked = checkNode(item, depth + 1, context);
    if ("reason" in checked) return checked.reason;
    nodes.push(checked.node);
  }
  return nodes;
}

function checkInlineContent(
  raw: unknown,
  context: { nodes: number },
): ReportInline[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return "conteúdo inválido";
  const nodes: ReportInline[] = [];
  for (const item of raw) {
    const checked = checkInline(item, context);
    if (typeof checked === "string") return checked;
    nodes.push(checked);
  }
  return nodes;
}

function checkNode(
  raw: unknown,
  depth: number,
  context: { nodes: number },
): Check {
  const node = asRecord(raw);
  if (!node || typeof node.type !== "string") return fail("bloco inválido");
  if (depth > MAX_DEPTH) return fail("documento aninhado demais");
  context.nodes += 1;
  if (context.nodes > MAX_NODES) return fail("documento grande demais");

  const attrs = asRecord(node.attrs) ?? {};

  switch (node.type) {
    case "paragraph": {
      const content = checkInlineContent(node.content, context);
      if (typeof content === "string") return fail(content);
      return { ok: true, node: { type: "paragraph", content } };
    }
    case "heading": {
      const level = optionalInt(attrs.level, 1, 6);
      if (level === null || level === undefined)
        return fail("título com nível inválido");
      const content = checkInlineContent(node.content, context);
      if (typeof content === "string") return fail(content);
      return { ok: true, node: { type: "heading", attrs: { level }, content } };
    }
    case "bulletList":
    case "orderedList":
    case "blockquote":
    case "listItem": {
      const content = checkContent(node.content, depth, context);
      if (typeof content === "string") return fail(content);
      if (node.type !== "blockquote" && node.type !== "listItem" && !content.length)
        return fail("lista vazia");
      return { ok: true, node: { type: node.type, content } };
    }
    case "codeBlock": {
      const language = optionalString(attrs.language, 40);
      if (language === null) return fail("linguagem de código inválida");
      const raw = Array.isArray(node.content) ? node.content : [];
      const text = raw
        .map((child) => asRecord(child))
        .filter((child): child is Record<string, unknown> => child !== null)
        .map((child) => (typeof child.text === "string" ? child.text : ""));
      const joined = text.join("");
      if (joined.length > MAX_TEXT) return fail("bloco de código longo demais");
      return {
        ok: true,
        node: {
          type: "codeBlock",
          ...(language ? { attrs: { language } } : {}),
          ...(joined ? { content: [{ type: "text", text: joined }] } : {}),
        },
      };
    }
    case "horizontalRule":
      return { ok: true, node: { type: "horizontalRule" } };
    case "table":
    case "tableRow": {
      const content = checkContent(node.content, depth, context);
      if (typeof content === "string") return fail(content);
      if (!content.length) return fail("tabela vazia");
      return { ok: true, node: { type: node.type, content } };
    }
    case "tableCell":
    case "tableHeader": {
      const colspan = optionalInt(attrs.colspan, 1, 20);
      const rowspan = optionalInt(attrs.rowspan, 1, 50);
      if (colspan === null || rowspan === null) return fail("célula com dimensão inválida");
      const content = checkContent(node.content, depth, context);
      if (typeof content === "string") return fail(content);
      return {
        ok: true,
        node: {
          type: node.type,
          ...(colspan || rowspan
            ? { attrs: { ...(colspan ? { colspan } : {}), ...(rowspan ? { rowspan } : {}) } }
            : {}),
          content,
        },
      };
    }
    case "image": {
      if (typeof attrs.src !== "string" || !checkImageSrc(attrs.src))
        return fail(
          "imagem deve ser PNG, JPEG ou WebP embutida — imagem externa não é permitida",
        );
      const alt = optionalString(attrs.alt, 300);
      const title = optionalString(attrs.title, 300);
      const width = optionalInt(attrs.width, 20, 100);
      if (alt === null || title === null || width === null)
        return fail("imagem com atributo inválido");
      return {
        ok: true,
        node: {
          type: "image",
          attrs: {
            src: attrs.src,
            ...(alt ? { alt } : {}),
            ...(title ? { title } : {}),
            ...(width ? { width } : {}),
          },
        },
      };
    }
    case "pageBreak":
      return { ok: true, node: { type: "pageBreak" } };
    case "dataBlock": {
      const kind = attrs.kind;
      if (typeof kind !== "string" || !DATA_BLOCK_KINDS.includes(kind as DataBlockKind))
        return fail("bloco de dados desconhecido");
      const title = optionalString(attrs.title, 200);
      const limit = optionalInt(attrs.limit, 1, 200);
      if (title === null || limit === null)
        return fail("bloco de dados com atributo inválido");
      return {
        ok: true,
        node: {
          type: "dataBlock",
          attrs: {
            kind: kind as DataBlockKind,
            ...(title ? { title } : {}),
            ...(limit ? { limit } : {}),
          },
        },
      };
    }
    default:
      return fail(`bloco "${node.type}" não é suportado`);
  }
}

export type ParseReportResult =
  | { ok: true; document: ReportDocument }
  | { ok: false; reason: string };

/** Valida e normaliza (remove `null` e atributos desconhecidos). */
export function readReportDocument(input: unknown): ParseReportResult {
  const root = asRecord(input);
  if (!root || root.type !== "doc") return { ok: false, reason: "documento sem raiz" };
  const context = { nodes: 0 };
  const content = checkContent(root.content, 0, context);
  if (typeof content === "string") return { ok: false, reason: content };
  const images = content.filter((node) => node.type === "image").length;
  if (images > MAX_IMAGES) return { ok: false, reason: "imagens demais no documento" };
  return { ok: true, document: { type: "doc", content } };
}

/** Compatibilidade: devolve `null` quando o documento não passa na allowlist. */
export function parseReportDocument(input: unknown): ReportDocument | null {
  const result = readReportDocument(input);
  return result.ok ? result.document : null;
}

export function emptyReportDocument(): ReportDocument {
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "Título do relatório" }],
      },
      { type: "paragraph" },
    ],
  };
}

const textNode = (value: string, bold = false): ReportText => ({
  type: "text",
  text: value,
  ...(bold ? { marks: [{ type: "bold" as const }] } : {}),
});

/** Modelo "Relatório mensal por categoria", com os blocos de dados no lugar. */
export function monthlyReportTemplate(input: {
  monthLabel: string;
  window: { from: string; to: string };
}): ReportDocument {
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [textNode(`Relatório de chamados — ${input.monthLabel}`)],
      },
      {
        type: "paragraph",
        content: [
          textNode("Período de "),
          textNode(formatDate(input.window.from), true),
          textNode(" a "),
          textNode(formatDate(input.window.to), true),
          textNode(
            ". Os números dos blocos abaixo vêm da captura do GLPI exibida no rodapé e são atualizados até a publicação.",
          ),
        ],
      },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [textNode("Visão geral")],
      },
      { type: "dataBlock", attrs: { kind: "stats" } },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [textNode("Evolução no período")],
      },
      { type: "dataBlock", attrs: { kind: "chart" } },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [textNode("Atendimentos por categoria")],
      },
      { type: "dataBlock", attrs: { kind: "categoryTable", limit: 20 } },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [textNode("Chamados considerados")],
      },
      { type: "dataBlock", attrs: { kind: "tickets", limit: 40 } },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [textNode("Considerações")],
      },
      {
        type: "paragraph",
        content: [
          textNode(
            "Escreva aqui a análise qualitativa do período: mudanças de sistema, chamados recorrentes e prioridades sugeridas.",
          ),
        ],
      },
    ],
  };
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

/** Texto simples do documento, usado para busca e para o título sugerido. */
export function reportDocumentText(document: ReportDocument) {
  const parts: string[] = [];
  const visit = (node: ReportNode) => {
    if (node.type === "image" || node.type === "dataBlock") return;
    if (node.type === "horizontalRule" || node.type === "pageBreak") return;
    if (node.type === "paragraph" || node.type === "heading") {
      for (const child of node.content ?? [])
        if (child.type === "text") parts.push(child.text);
      return;
    }
    if ("content" in node && Array.isArray(node.content))
      for (const child of node.content as ReportNode[]) visit(child);
  };
  for (const node of document.content) visit(node);
  return parts.join(" ").slice(0, 4_000);
}
