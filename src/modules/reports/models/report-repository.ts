import { and, desc, eq, max } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { recordAdministrativeAudit } from "@/modules/auth/services/audit-service";
import { integrationSync } from "@/shared/lib/integrations/sync-schema";
import { report, reportVersion } from "./report-schema";
import type {
  ReportDetail,
  ReportSnapshot,
  ReportSummary,
  ReportWindow,
} from "./report-types";

type ReportRow = typeof report.$inferSelect;
type VersionRow = typeof reportVersion.$inferSelect;

/**
 * A auditoria grava `actor_id` como uuid com FK para `users`. O modo de teste
 * local usa um principal sem usuário persistido, então o evento é registrado
 * sem autor em vez de falhar a operação inteira.
 */
function auditActor(actorId: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    actorId,
  )
    ? actorId
    : null;
}

function windowOf(filters: Record<string, unknown>): ReportWindow | null {
  const from = filters.openedFrom;
  const to = filters.openedTo;
  return typeof from === "string" && typeof to === "string" ? { from, to } : null;
}

function toSummary(row: ReportRow): ReportSummary {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    version: row.currentVersion,
    author: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    window: windowOf(row.filters),
    captureAt:
      typeof row.filters.captureAt === "string" ? row.filters.captureAt : null,
  };
}

export function createReportRepository(database: PostgresJsDatabase) {
  return {
    async list(): Promise<ReportSummary[]> {
      const rows = await database
        .select()
        .from(report)
        .orderBy(desc(report.updatedAt))
        .limit(200);
      return rows.map(toSummary);
    },

    async get(id: string): Promise<ReportDetail | null> {
      const [row] = await database.select().from(report).where(eq(report.id, id));
      if (!row) return null;
      const versions = await database
        .select()
        .from(reportVersion)
        .where(eq(reportVersion.reportId, id))
        .orderBy(desc(reportVersion.version))
        .limit(50);
      const latest = versions[0];
      return {
        ...toSummary(row),
        doc: row.doc,
        versions: versions.map((version) => ({
          version: version.version,
          publishedAt: version.publishedAt.toISOString(),
          publishedBy: version.publishedBy,
          hash: version.hash,
          captureAt: version.captureAt?.toISOString() ?? null,
        })),
        publishedHtml: latest?.html ?? null,
        publishedHash: latest?.hash ?? null,
        publishedAt: latest?.publishedAt.toISOString() ?? null,
      };
    },

    /** Documento e snapshot da última versão publicada, para impressão. */
    async published(id: string, version?: number) {
      const [row] = await database
        .select()
        .from(reportVersion)
        .where(
          version
            ? and(eq(reportVersion.reportId, id), eq(reportVersion.version, version))
            : eq(reportVersion.reportId, id),
        )
        .orderBy(desc(reportVersion.version))
        .limit(1);
      return row ?? null;
    },

    async create(input: {
      title: string;
      filters: Record<string, unknown>;
      doc: Record<string, unknown>;
      author: string;
    }): Promise<ReportSummary> {
      const [row] = await database
        .insert(report)
        .values({
          title: input.title,
          filters: input.filters,
          doc: input.doc,
          createdBy: input.author,
        })
        .returning();
      return toSummary(row);
    },

    async save(
      id: string,
      input: { title: string; doc: Record<string, unknown>; actorId: string },
    ): Promise<boolean> {
      const [row] = await database
        .update(report)
        .set({
          title: input.title,
          doc: input.doc,
          updatedAt: new Date(),
        })
        .where(eq(report.id, id))
        .returning({ id: report.id });
      if (!row) return false;
      await recordAdministrativeAudit(database, {
        actorId: auditActor(input.actorId),
        operation: "report.saved",
        entityType: "report",
        entityId: id,
        result: "success",
      });
      return true;
    },

    async publish(input: {
      id: string;
      title: string;
      doc: Record<string, unknown>;
      html: string;
      hash: string;
      snapshot: ReportSnapshot;
      captureAt: string | null;
      actorId: string;
    }): Promise<number | null> {
      return database.transaction(async (tx) => {
        const [current] = await tx
          .select({ version: max(reportVersion.version) })
          .from(reportVersion)
          .where(eq(reportVersion.reportId, input.id));
        const next = (current?.version ?? 0) + 1;
        const [row] = await tx
          .select({ id: report.id })
          .from(report)
          .where(eq(report.id, input.id));
        if (!row) return null;
        await tx.insert(reportVersion).values({
          reportId: input.id,
          version: next,
          doc: input.doc,
          html: input.html,
          snapshot: input.snapshot,
          hash: input.hash,
          captureAt: input.captureAt ? new Date(input.captureAt) : null,
          publishedBy: input.actorId,
        });
        await tx
          .update(report)
          .set({
            title: input.title,
            status: "published",
            doc: input.doc,
            currentVersion: next,
            updatedAt: new Date(),
          })
          .where(eq(report.id, input.id));
        await recordAdministrativeAudit(tx, {
          actorId: auditActor(input.actorId),
          operation: "report.published",
          entityType: "report",
          entityId: input.id,
          result: "success",
        });
        return next;
      });
    },

    async remove(id: string, actorId: string): Promise<boolean> {
      const [row] = await database
        .delete(report)
        .where(and(eq(report.id, id), eq(report.status, "draft")))
        .returning({ id: report.id });
      if (!row) return false;
      await recordAdministrativeAudit(database, {
        actorId: auditActor(actorId),
        operation: "report.deleted",
        entityType: "report",
        entityId: id,
        result: "success",
      });
      return true;
    },

    /** Última captura do GLPI, usada como carimbo do período. */
    async captureAt(): Promise<string | null> {
      const [row] = await database
        .select({ succeededAt: integrationSync.succeededAt })
        .from(integrationSync)
        .where(eq(integrationSync.source, "glpi"));
      return row?.succeededAt ? row.succeededAt.toISOString() : null;
    },
  };
}

export type ReportRepository = ReturnType<typeof createReportRepository>;
export type ReportVersionRow = VersionRow;
