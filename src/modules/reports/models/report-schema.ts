import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ReportSnapshot, ReportStatus } from "./report-types";

/**
 * Relatório institucional. O documento vive em `doc` como JSON (formato do
 * editor) — o HTML é derivado e só a versão publicada o guarda.
 */
export const report = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    status: text("status")
      .$type<ReportStatus>()
      .notNull()
      .default("draft"),
    filters: jsonb("filters").$type<Record<string, unknown>>().notNull(),
    doc: jsonb("doc").$type<Record<string, unknown>>().notNull(),
    currentVersion: integer("current_version").notNull().default(0),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("reports_updated_idx").on(table.updatedAt)],
);

/**
 * Versão publicada: imutável. Guarda o documento, o HTML renderizado, o
 * snapshot dos números e o hash que identifica o que foi publicado.
 */
export const reportVersion = pgTable(
  "report_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => report.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    doc: jsonb("doc").$type<Record<string, unknown>>().notNull(),
    html: text("html").notNull(),
    snapshot: jsonb("snapshot").$type<ReportSnapshot>().notNull(),
    captureAt: timestamp("capture_at", { withTimezone: true }),
    hash: text("hash").notNull(),
    publishedBy: text("published_by").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("report_versions_report_version_idx").on(
      table.reportId,
      table.version,
    ),
  ],
);
