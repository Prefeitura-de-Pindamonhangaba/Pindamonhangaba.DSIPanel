import type { Principal } from "@/modules/auth/models/access-types";
import { canAccess } from "@/modules/auth/services/access-service";
import { municipalToday } from "@/shared/lib/integrations/normalization";
import type { TicketRow } from "@/modules/tickets/services/ticket-rows";
import type { ReportRepository } from "../models/report-repository";
import type { ReportSnapshot, ReportWindow } from "../models/report-types";
import {
  emptyReportDocument,
  monthlyReportTemplate,
  parseReportDocument,
  readReportDocument,
  type ReportDocument,
} from "./report-document";
import { buildReportSnapshot } from "./report-data";
import { hashReportHtml, renderReportHtml } from "./report-render";

export class ReportError extends Error {
  constructor(
    message: string,
    readonly kind: "forbidden" | "invalid" | "not_found" | "conflict",
  ) {
    super(message);
  }
}

const MAX_RANGE_DAYS = 800;

function ensureRead(actor: Principal) {
  if (!canAccess(actor, "reports:read"))
    throw new ReportError("Você não possui acesso aos relatórios.", "forbidden");
}
function ensureWrite(actor: Principal) {
  if (!canAccess(actor, "reports:write"))
    throw new ReportError(
      "Você não possui permissão para editar relatórios.",
      "forbidden",
    );
}

export function reportWindowFrom(input: { from?: string; to?: string }): ReportWindow {
  const today = municipalToday();
  const previous = (() => {
    const [year, month] = today.split("-").map(Number);
    const start = new Date(Date.UTC(year, month - 2, 1));
    const end = new Date(Date.UTC(year, month - 1, 0));
    const iso = (date: Date) => date.toISOString().slice(0, 10);
    return { from: iso(start), to: iso(end) };
  })();
  const from = input.from ?? previous.from;
  const to = input.to ?? previous.to;
  const pattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!pattern.test(from) || !pattern.test(to))
    throw new ReportError("Informe datas no formato AAAA-MM-DD.", "invalid");
  if (from > to)
    throw new ReportError("A data inicial deve ser anterior à final.", "invalid");
  const days =
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
    86_400_000;
  if (!Number.isFinite(days) || days > MAX_RANGE_DAYS)
    throw new ReportError("O período máximo é de cerca de dois anos.", "invalid");
  return { from, to };
}

function windowTitle(window: ReportWindow) {
  const label = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return { year, month, day };
  };
  const start = label(window.from);
  const end = label(window.to);
  if (start.year === end.year && start.month === end.month) {
    const month = new Intl.DateTimeFormat("pt-BR", {
      month: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(start.year, start.month - 1, 1)));
    return `${month} de ${start.year}`;
  }
  const br = (value: string) => value.split("-").reverse().join("/");
  return `${br(window.from)} a ${br(window.to)}`;
}

export function createReportService(
  repository: ReportRepository,
  dataSource: () => Promise<{ rows: TicketRow[]; captureAt: string | null }>,
) {
  const snapshotFor = async (window: ReportWindow) => {
    const { rows, captureAt } = await dataSource();
    return buildReportSnapshot(rows, { window, captureAt });
  };

  return {
    async list(actor: Principal) {
      ensureRead(actor);
      return repository.list();
    },

    async detail(actor: Principal, id: string) {
      ensureRead(actor);
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      const window = detail.window ?? reportWindowFrom({});
      const snapshot = await snapshotFor(window);
      return {
        report: detail,
        snapshot,
        canWrite: canAccess(actor, "reports:write"),
      };
    },

    async create(
      actor: Principal,
      input: {
        title?: string;
        from?: string;
        to?: string;
        template?: "blank" | "monthly";
        copyOf?: string;
      },
    ) {
      ensureWrite(actor);
      const window = reportWindowFrom(input);
      let doc: ReportDocument;
      let title: string;
      if (input.copyOf) {
        const source = await repository.get(input.copyOf);
        if (!source) throw new ReportError("Relatório de origem não encontrado.", "not_found");
        const parsed = parseReportDocument(source.doc);
        if (!parsed) throw new ReportError("Documento de origem inválido.", "invalid");
        doc = parsed;
        title = `${source.title} (cópia)`;
      } else if (input.template === "blank") {
        doc = emptyReportDocument();
        title = input.title?.trim() || `Relatório ${windowTitle(window)}`;
      } else {
        doc = monthlyReportTemplate({ monthLabel: windowTitle(window), window });
        title = input.title?.trim() || `Relatório de chamados — ${windowTitle(window)}`;
      }
      if (title.length > 160)
        throw new ReportError("O título deve ter até 160 caracteres.", "invalid");
      const captureAt = await repository.captureAt();
      return repository.create({
        title,
        filters: { openedFrom: window.from, openedTo: window.to, captureAt },
        doc: doc as unknown as Record<string, unknown>,
        author: actor.id,
      });
    },

    async save(
      actor: Principal,
      id: string,
      input: { title: string; doc: unknown },
    ) {
      ensureWrite(actor);
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      const title = input.title.trim();
      if (!title || title.length > 160)
        throw new ReportError("O título deve ter de 1 a 160 caracteres.", "invalid");
      const doc = readReportDocument(input.doc);
      if (!doc.ok)
        throw new ReportError(
          `O documento tem um trecho não suportado (${doc.reason}). Nada foi salvo.`,
          "invalid",
        );
      const saved = await repository.save(id, {
        title,
        doc: doc.document as unknown as Record<string, unknown>,
        actorId: actor.id,
      });
      if (!saved) throw new ReportError("Relatório não encontrado.", "not_found");
      return { savedAt: new Date().toISOString() };
    },

    async publish(actor: Principal, id: string) {
      ensureWrite(actor);
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      const doc = parseReportDocument(detail.doc);
      if (!doc) throw new ReportError("Documento inválido.", "invalid");
      const snapshot = await snapshotFor(detail.window ?? reportWindowFrom({}));
      const html = renderReportHtml(doc, snapshot);
      const hash = hashReportHtml(html);
      const version = await repository.publish({
        id,
        title: detail.title,
        doc: doc as unknown as Record<string, unknown>,
        html,
        hash,
        snapshot,
        captureAt: snapshot.captureAt,
        actorId: actor.id,
      });
      if (!version) throw new ReportError("Relatório não encontrado.", "not_found");
      return { version, hash };
    },

    /** HTML para leitura/impressão: versão publicada se existir, senão prévia. */
    async printable(actor: Principal, id: string, version?: number) {
      ensureRead(actor);
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      const stored = await repository.published(id, version);
      if (stored)
        return {
          title: detail.title,
          html: stored.html,
          hash: stored.hash,
          version: stored.version,
          publishedAt: stored.publishedAt.toISOString(),
          snapshot: stored.snapshot,
          isDraft: false,
        };
      const doc = parseReportDocument(detail.doc);
      if (!doc) throw new ReportError("Documento inválido.", "invalid");
      const snapshot = await snapshotFor(detail.window ?? reportWindowFrom({}));
      const html = renderReportHtml(doc, snapshot);
      return {
        title: detail.title,
        html,
        hash: hashReportHtml(html),
        version: 0,
        publishedAt: null,
        snapshot,
        isDraft: true,
      };
    },

    async remove(actor: Principal, id: string) {
      ensureWrite(actor);
      const removed = await repository.remove(id, actor.id);
      if (!removed)
        throw new ReportError(
          "Só é possível excluir rascunhos existentes.",
          "conflict",
        );
      return { removed: true };
    },

    async duplicate(actor: Principal, id: string) {
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      return this.create(actor, {
        copyOf: id,
        from: detail.window?.from,
        to: detail.window?.to,
      });
    },

    /** Snapshot atual do recorte, para a prévia dos blocos na edição. */
    async preview(actor: Principal, id: string): Promise<ReportSnapshot> {
      ensureRead(actor);
      const detail = await repository.get(id);
      if (!detail) throw new ReportError("Relatório não encontrado.", "not_found");
      return snapshotFor(detail.window ?? reportWindowFrom({}));
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
