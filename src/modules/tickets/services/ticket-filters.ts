import { z } from "zod";
import {
  daysSince,
  municipalDate,
  municipalToday,
  normalizeName,
} from "@/shared/lib/integrations/normalization";
import type { TicketRow } from "./ticket-rows";
import { categoryMatches, expandPriorityValues } from "./ticket-policy";

// Parâmetros multivalor chegam como string ou array (searchParams do Next).
const asList = (value: unknown) => {
  const values = Array.isArray(value)
    ? value
    : value === undefined
      ? []
      : [value];
  return [...new Set(values.map((item) => String(item).trim()))].filter(
    Boolean,
  );
};
const numericList =
  (max: number, min = 1) =>
  (value: unknown) =>
    asList(value)
      .map(Number)
      .filter((item) => Number.isInteger(item) && item >= min && item <= max);
const SLA_VALUES = [
  "overdue",
  "on_time",
  "pending",
  "not_configured",
  "unknown",
] as const;
const LINK_VALUES = [
  "manual",
  "glpi",
  "supplier",
  "ambiguous",
  "unassigned",
] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Filtros compartilhados entre a fila e as análises. Cada campo tem o próprio
 * fallback: um parâmetro inválido não descarta os demais.
 */
export const baseFiltersSchema = z.object({
  q: z.string().trim().max(120).default("").catch(""),
  status: z.enum(["open", "all", "overdue"]).default("open").catch("open"),
  group: z.string().max(100).default("").catch(""),
  page: z.coerce.number().int().positive().max(100000).default(1).catch(1),
  // Caminho da categoria, com __sem_categoria__ para os não classificados.
  category: z
    .preprocess(asList, z.array(z.string().max(200)).max(50))
    .catch([]),
  // 1 incidente, 2 requisição.
  type: z
    .preprocess(numericList(2), z.array(z.number().int()).max(2))
    .catch([]),
  role: z
    .preprocess(asList, z.array(z.enum(["assigned", "observer"])).max(2))
    .catch([]),
  states: z
    .preprocess(numericList(6), z.array(z.number().int()).max(6))
    .catch([]),
  sla: z.preprocess(asList, z.array(z.enum(SLA_VALUES)).max(5)).catch([]),
  link: z.preprocess(asList, z.array(z.enum(LINK_VALUES)).max(5)).catch([]),
  supplier: z
    .preprocess(
      numericList(Number.MAX_SAFE_INTEGER),
      z.array(z.number().int()).max(20),
    )
    .catch([]),
  // "4+" é aceito e expandido para 4, 5 e 6.
  priority: z
    .preprocess(
      (value) => expandPriorityValues(asList(value)),
      z.array(z.number().int().min(1).max(6)).max(6),
    )
    .catch([]),
  openedFrom: z.string().regex(DATE).optional().catch(undefined),
  openedTo: z.string().regex(DATE).optional().catch(undefined),
  stale: z.coerce.number().int().min(1).max(3650).optional().catch(undefined),
  due: z
    .preprocess(
      asList,
      z.array(z.enum(["overdue", "today", "7d", "none"])).max(4),
    )
    .catch([]),
  sort: z
    .enum([
      "urgency",
      "opened_asc",
      "opened_desc",
      "updated_asc",
      "due_asc",
      "priority_desc",
    ])
    .default("urgency")
    .catch("urgency"),
});

/** Filtros já normalizados: todos os campos presentes. */
export type TicketFilters = z.output<typeof baseFiltersSchema>;
export function normalizeFilters(input: unknown): TicketFilters {
  return baseFiltersSchema.parse(input);
}

export const sorters: Record<
  TicketFilters["sort"],
  (a: TicketRow, b: TicketRow) => number
> = {
  urgency: (a, b) =>
    Number(b.overdue) - Number(a.overdue) ||
    b.priority - a.priority ||
    a.openedAt.localeCompare(b.openedAt),
  opened_asc: (a, b) => a.openedAt.localeCompare(b.openedAt),
  opened_desc: (a, b) => b.openedAt.localeCompare(a.openedAt),
  updated_asc: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
  due_asc: (a, b) =>
    (a.resolutionDueAt ?? "9999").localeCompare(b.resolutionDueAt ?? "9999"),
  priority_desc: (a, b) =>
    b.priority - a.priority || a.openedAt.localeCompare(b.openedAt),
};

/**
 * Predicado único da fila e das análises. `status` é o recorte macro; os
 * demais campos são combinados com AND, e OR dentro de cada campo.
 */
export function matchesFilters(
  ticket: TicketRow,
  filters: TicketFilters,
  now: Date,
) {
  const today = municipalToday(now);
  const rawQuery = filters.q.trim();
  const needle = normalizeName(rawQuery);
  const numericQuery = /^#?\d+$/.test(rawQuery)
    ? rawQuery.replace(/^#/, "")
    : null;

  if (
    filters.status !== "all" &&
    (![1, 2, 3, 4].includes(ticket.status) ||
      (filters.status === "overdue" && !ticket.overdue))
  )
    return false;
  if (filters.group && filters.group !== ticket.groupKey) return false;
  if (!categoryMatches(ticket.categoryTitle, filters.category)) return false;
  if (
    filters.type.length &&
    (ticket.ticketType === null || !filters.type.includes(ticket.ticketType))
  )
    return false;
  if (
    filters.role.length &&
    !ticket.groupRoles.some((role) => filters.role.includes(role))
  )
    return false;
  if (filters.states.length && !filters.states.includes(ticket.status))
    return false;
  if (filters.sla.length && !filters.sla.includes(ticket.slaState))
    return false;
  if (filters.link.length && !filters.link.includes(ticket.matchReason))
    return false;
  if (
    filters.supplier.length &&
    !ticket.suppliers.some((supplier) => filters.supplier.includes(supplier.id))
  )
    return false;
  if (filters.priority.length && !filters.priority.includes(ticket.priority))
    return false;

  if (filters.openedFrom || filters.openedTo) {
    const opened = municipalDate(ticket.openedAt);
    if (filters.openedFrom && opened < filters.openedFrom) return false;
    if (filters.openedTo && opened > filters.openedTo) return false;
  }
  if (filters.stale && daysSince(ticket.updatedAt, now) < filters.stale)
    return false;

  if (filters.due.length) {
    const due = ticket.resolutionDueAt;
    const matched = filters.due.some((value) => {
      if (value === "none") return due === null;
      if (due === null) return false;
      const limit = Date.parse(due);
      if (value === "overdue") return limit < now.getTime();
      if (value === "today") return municipalDate(due) === today;
      return limit >= now.getTime() && limit <= now.getTime() + 7 * 86400000;
    });
    if (!matched) return false;
  }

  if (!rawQuery) return true;
  if (numericQuery) {
    if (String(ticket.sourceId).includes(numericQuery)) return true;
    // CNPJ digitado sem pontuação compara apenas dígitos.
    if (
      numericQuery.length >= 11 &&
      ticket.suppliers.some((supplier) =>
        (supplier.document ?? "").includes(numericQuery),
      )
    )
      return true;
  }
  return normalizeName(
    `${ticket.sourceId} ${ticket.title} ${ticket.categoryTitle ?? ""} ${ticket.suppliers.map((supplier) => supplier.name).join(" ")} ${ticket.contract?.number ?? ""}`,
  ).includes(needle);
}
