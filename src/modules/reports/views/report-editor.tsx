"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReportDetail, ReportSnapshot } from "../models/report-types";
import { readReportDocument } from "../services/report-document";

const SnapshotContext = createContext<ReportSnapshot | null>(null);

const BLOCK_LABELS: Record<string, string> = {
  stats: "Indicadores do período",
  categoryTable: "Tabela por categoria",
  chart: "Gráfico mensal",
  tickets: "Lista de chamados",
};

function DataBlockView({ node }: { node: { attrs: Record<string, unknown> } }) {
  const snapshot = useContext(SnapshotContext);
  const kind = String(node.attrs.kind);
  const summary = (() => {
    if (!snapshot) return "dados indisponíveis";
    if (kind === "stats")
      return `${snapshot.totals.opened} abertos · ${snapshot.totals.solved} encerrados · backlog ${snapshot.totals.backlog}`;
    if (kind === "categoryTable")
      return `${snapshot.categories.length} categorias no recorte`;
    if (kind === "chart") {
      const months = snapshot.series.labels.length;
      return `${months} ${months === 1 ? "mês" : "meses"}`;
    }
    return `${snapshot.tickets.length} chamados no período`;
  })();
  return (
    <NodeViewWrapper className="report-block-card" data-data-block="true">
      <div>
        <strong>{BLOCK_LABELS[kind] ?? kind}</strong>
        <span>{summary}</span>
      </div>
      <em>bloco de dados · atualiza com a captura</em>
    </NodeViewWrapper>
  );
}

const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: () => [
    "div",
    {
      "data-page-break": "true",
      class: "report-page-break report-page-break--editor",
    },
  ],
});

const DataBlock = Node.create({
  name: "dataBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes: () => ({
    kind: { default: "stats" },
    title: { default: null },
    limit: { default: null },
  }),
  parseHTML: () => [{ tag: "div[data-data-block]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-data-block": "true" }),
  ],
  addNodeView: () => ReactNodeViewRenderer(DataBlockView),
});

/** Reduz a imagem no navegador: nada de `sharp` no servidor (decisão D4). */
async function readImageAsDataUrl(file: File): Promise<{ src: string; alt: string }> {
  const isPng = file.type === "image/png";
  const bitmap = await createImageBitmap(file);
  const maxWidth = 1600;
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível tratar a imagem.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const src = isPng
    ? canvas.toDataURL("image/png")
    : canvas.toDataURL("image/jpeg", 0.82);
  if (src.length > 2_500_000) throw new Error("Imagem muito grande mesmo após reduzir. Use uma imagem menor.");
  return { src, alt: file.name.replace(/\.[a-z0-9]+$/i, "") };
}

export function ReportEditor({
  report,
  snapshot,
  canWrite,
}: {
  report: ReportDetail;
  snapshot: ReportSnapshot;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(report.title);
  const [status, setStatus] = useState<
    { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: string } | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [published, setPublished] = useState<{ version: number; hash: string } | null>(
    report.versions[0] ? { version: report.versions[0].version, hash: report.versions[0].hash } : null,
  );
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef(title);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const initialDoc = useMemo(() => {
    const parsed = readReportDocument(report.doc);
    return (
      (parsed.ok ? parsed.document : null) ?? {
        type: "doc" as const,
        content: [{ type: "paragraph" as const }],
      }
    );
  }, [report.doc]);

  const save = useCallback(
    async (editor: Editor, nextTitle: string) => {
      setStatus({ kind: "saving" });
      try {
        const response = await fetch(`/api/reports/${report.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: nextTitle, doc: editor.getJSON() }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { message?: string };
          throw new Error(body.message ?? "Falha ao salvar.");
        }
        setStatus({
          kind: "saved",
          at: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        });
      } catch (error) {
        setStatus({
          kind: "error",
          message: error instanceof Error ? error.message : "Falha ao salvar.",
        });
      }
    },
    [report.id],
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: canWrite,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: { openOnClick: false },
      }),
      Image.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      PageBreak,
      DataBlock,
    ],
    content: initialDoc,
    editorProps: {
      attributes: {
        class: "report-prose",
        "aria-label": "Conteúdo do relatório",
      },
    },
    onUpdate: ({ editor: instance }) => {
      if (!canWrite) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(instance, titleRef.current), 2000);
    },
  });

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const command = (action: (editor: Editor) => void) => () => {
    if (!editor || !canWrite) return;
    action(editor);
    editor.commands.focus();
  };

  const onPickImage = async (file: File | undefined) => {
    if (!file || !editor) return;
    try {
      const image = await readImageAsDataUrl(file);
      editor.chain().focus().setImage({ src: image.src, alt: image.alt }).run();
    } catch (error) {
      setStatus({
        kind: "error",
        message: error instanceof Error ? error.message : "Imagem inválida.",
      });
    }
  };

  const toggleLink = () => {
    if (!editor || !canWrite) return;
    const previous = (editor.getAttributes("link").href as string | undefined) ?? "";
    const url = window.prompt("Endereço do link (https://…)", previous || "https://");
    if (url === null) return;
    const value = url.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: value }).run();
  };

  const publish = async () => {
    if (!editor || !canWrite) return;
    setBusy(true);
    try {
      await save(editor, title);
      const response = await fetch(`/api/reports/${report.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      });
      const body = (await response.json()) as { version?: number; hash?: string; message?: string };
      if (!response.ok) throw new Error(body.message ?? "Falha ao publicar.");
      setPublished({ version: body.version ?? 0, hash: body.hash ?? "" });
      router.refresh();
    } catch (error) {
      setStatus({
        kind: "error",
        message: error instanceof Error ? error.message : "Falha ao publicar.",
      });
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async () => {
    setBusy(true);
    try {
      const response = await fetch(`/api/reports/${report.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const body = (await response.json()) as { id?: string; message?: string };
      if (!response.ok || !body.id) throw new Error(body.message ?? "Falha ao duplicar.");
      router.push(`/reports/${body.id}`);
    } catch (error) {
      setStatus({
        kind: "error",
        message: error instanceof Error ? error.message : "Falha ao duplicar.",
      });
    } finally {
      setBusy(false);
    }
  };

  const savedLabel =
    status.kind === "saving"
      ? "Salvando…"
      : status.kind === "saved"
        ? `Salvo às ${status.at}`
        : status.kind === "error"
          ? status.message
          : "Alterações são salvas automaticamente";

  return (
    <SnapshotContext.Provider value={snapshot}>
      <section className="report-editor">
        <header className="report-editor-head">
          <div>
            <p className="eyebrow">Relatório</p>
            <input
              className="report-title-input"
              value={title}
              disabled={!canWrite}
              maxLength={160}
              onChange={(event) => {
                setTitle(event.target.value);
                titleRef.current = event.target.value;
                if (timer.current) clearTimeout(timer.current);
                if (editor && canWrite)
                  timer.current = setTimeout(() => void save(editor, event.target.value), 2000);
              }}
              aria-label="Título do relatório"
            />
            <p className="report-meta">
              Recorte {report.window ? `${formatDate(report.window.from)} a ${formatDate(report.window.to)}` : "—"} ·{" "}
              {report.captureAt ? `dados da captura de ${formatStamp(report.captureAt)}` : "sem captura registrada"}
            </p>
          </div>
          <div className="report-editor-actions">
            <span className={`report-save-state ${status.kind === "error" ? "is-error" : ""}`} role="status">
              {savedLabel}
            </span>
            <Link className="secondary-button" href={`/reports/${report.id}/imprimir`} target="_blank">
              Imprimir / PDF
            </Link>
            {canWrite && (
              <>
                <button type="button" className="secondary-button" onClick={duplicate} disabled={busy}>
                  Duplicar
                </button>
                <button type="button" className="primary-button" onClick={publish} disabled={busy}>
                  {busy ? "Publicando…" : "Publicar versão"}
                </button>
              </>
            )}
          </div>
        </header>

        {published && (
          <p className="report-published">
            Versão <strong>{published.version}</strong> publicada · hash{" "}
            <code>{published.hash.slice(0, 16)}</code> · o documento publicado não muda; editar
            cria uma nova versão ao publicar de novo.
          </p>
        )}

        {canWrite && (
          <div className="report-toolbar" role="toolbar" aria-label="Formatação">
            <div className="report-toolbar-group">
              <button type="button" aria-label="Parágrafo" onClick={command((e) => e.chain().setParagraph().run())}>
                ¶
              </button>
              <button type="button" onClick={command((e) => e.chain().toggleHeading({ level: 1 }).run())}>
                T1
              </button>
              <button type="button" onClick={command((e) => e.chain().toggleHeading({ level: 2 }).run())}>
                T2
              </button>
              <button type="button" onClick={command((e) => e.chain().toggleHeading({ level: 3 }).run())}>
                T3
              </button>
              <button type="button" onClick={command((e) => e.chain().toggleHeading({ level: 4 }).run())}>
                T4
              </button>
            </div>
            <div className="report-toolbar-group">
              <button type="button" aria-label="Negrito" onClick={command((e) => e.chain().toggleBold().run())}>
                <strong>B</strong>
              </button>
              <button type="button" aria-label="Itálico" onClick={command((e) => e.chain().toggleItalic().run())}>
                <em>I</em>
              </button>
              <button type="button" aria-label="Riscado" onClick={command((e) => e.chain().toggleStrike().run())}>
                <s>S</s>
              </button>
              <button type="button" aria-label="Código" onClick={command((e) => e.chain().toggleCode().run())}>
                {"</>"}
              </button>
              <button type="button" aria-label="Sublinhado" onClick={command((e) => e.chain().toggleUnderline().run())}>
                <u>U</u>
              </button>
            </div>
            <div className="report-toolbar-group">
              <button type="button" aria-label="Lista com marcadores" onClick={command((e) => e.chain().toggleBulletList().run())}>
                • Lista
              </button>
              <button type="button" aria-label="Lista numerada" onClick={command((e) => e.chain().toggleOrderedList().run())}>
                1. Lista
              </button>
              <button
                type="button"
                aria-label="Inserir tabela"
                onClick={command((e) => e.chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
              >
                Tabela
              </button>
              <button type="button" aria-label="Inserir imagem" onClick={() => fileRef.current?.click()}>
                Imagem
              </button>
              <button
                type="button"
                aria-label="Quebra de página"
                onClick={command((e) => e.chain().insertContent({ type: "pageBreak" }).run())}
              >
                Quebra
              </button>
              <button
                type="button"
                aria-label="Citação"
                onClick={command((e) => e.chain().toggleBlockquote().run())}
              >
                Citação
              </button>
              <button
                type="button"
                aria-label="Bloco de código"
                onClick={command((e) => e.chain().toggleCodeBlock().run())}
              >
                Código
              </button>
              <button
                type="button"
                aria-label="Linha horizontal"
                onClick={command((e) => e.chain().setHorizontalRule().run())}
              >
                Linha
              </button>
              <button type="button" aria-label="Link" onClick={toggleLink}>
                Link
              </button>
              <button
                type="button"
                aria-label="Desfazer"
                onClick={command((e) => e.chain().undo().run())}
              >
                ↺
              </button>
              <button
                type="button"
                aria-label="Refazer"
                onClick={command((e) => e.chain().redo().run())}
              >
                ↻
              </button>
            </div>
            <div className="report-toolbar-group report-toolbar-blocks">
              {(["stats", "categoryTable", "chart", "tickets"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={command((e) =>
                    e.chain().insertContent({ type: "dataBlock", attrs: { kind } }).run(),
                  )}
                >
                  + {BLOCK_LABELS[kind]}
                </button>
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              onChange={(event) => {
                void onPickImage(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
        )}

        <div className={`report-paper ${canWrite ? "" : "is-readonly"}`}>
          <EditorContent editor={editor} />
        </div>
      </section>
    </SnapshotContext.Provider>
  );
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}
function formatStamp(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}
