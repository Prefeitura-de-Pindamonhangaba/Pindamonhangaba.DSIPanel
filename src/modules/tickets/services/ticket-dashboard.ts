import type { DsiTicket } from "../models/ticket-types";
import type { MunicipalContract } from "@/modules/contracts/models/contract-types";
import { municipalToday } from "@/shared/lib/integrations/normalization";
import { CATEGORY_UNASSIGNED, hasSla, isOpenTicket } from "./ticket-policy";
import { matchesFilters, normalizeFilters, sorters } from "./ticket-filters";
import type { TicketFilters } from "./ticket-filters";
import { buildTicketRows } from "./ticket-rows";

export type { TicketFilters } from "./ticket-filters";
export function prepareTicketDashboard(
  tickets: DsiTicket[],
  catalog: MunicipalContract[],
  bindings: { ticketId: number; contractSourceId: string }[],
  input: Partial<TicketFilters>,
  now = new Date(),
) {
  const filters: TicketFilters = normalizeFilters(input);
  const rows = buildTicketRows(tickets, catalog, bindings, municipalToday(now));
  const open = rows.filter(isOpenTicket);
  const recentSolved = rows.filter(
    (ticket) =>
      [5, 6].includes(ticket.status) &&
      ticket.solvedAt &&
      Date.parse(ticket.solvedAt) >= now.getTime() - 30 * 86400000,
  );
  const groups = new Map<
    string,
    {
      key: string;
      title: string;
      supplier: string;
      open: number;
      overdue: number;
      total: number;
    }
  >();
  for (const ticket of rows) {
    const group = groups.get(ticket.groupKey) ?? {
      key: ticket.groupKey,
      title: ticket.contract
        ? `Contrato ${ticket.contract.number}`
        : ticket.suppliers.map((supplier) => supplier.name).join(" / ") ||
          "Sem contrato ou fornecedor",
      supplier:
        ticket.contract?.supplierName ??
        ticket.suppliers.map((supplier) => supplier.name).join(" / "),
      open: 0,
      overdue: 0,
      total: 0,
    };
    group.total++;
    if (isOpenTicket(ticket)) {
      group.open++;
      if (ticket.overdue) group.overdue++;
    }
    groups.set(group.key, group);
  }
  const categoryGroups = new Map<
    string,
    {
      key: string;
      title: string;
      open: number;
      overdue: number;
      total: number;
    }
  >();
  for (const ticket of rows) {
    const key = ticket.categoryTitle ?? CATEGORY_UNASSIGNED;
    const category = categoryGroups.get(key) ?? {
      key,
      title: ticket.categoryTitle ?? "Sem categoria",
      open: 0,
      overdue: 0,
      total: 0,
    };
    category.total++;
    if (isOpenTicket(ticket)) {
      category.open++;
      if (ticket.overdue) category.overdue++;
    }
    categoryGroups.set(key, category);
  }
  const categoryCounts = new Map<string, number>();
  const typeCounts = { incident: 0, request: 0, unknown: 0 };
  const roleCounts = { assigned: 0, observer: 0 };
  const stateCounts: Record<number, number> = {};
  const slaCounts: Record<string, number> = {};
  const linkCounts: Record<string, number> = {};
  const priorityCounts: Record<number, number> = {};
  const supplierCounts = new Map<
    number,
    { id: number; name: string; count: number }
  >();
  for (const ticket of rows) {
    const key = ticket.categoryTitle ?? CATEGORY_UNASSIGNED;
    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
    if (ticket.ticketType === 1) typeCounts.incident++;
    else if (ticket.ticketType === 2) typeCounts.request++;
    else typeCounts.unknown++;
    for (const role of ticket.groupRoles) roleCounts[role]++;
    stateCounts[ticket.status] = (stateCounts[ticket.status] ?? 0) + 1;
    slaCounts[ticket.slaState] = (slaCounts[ticket.slaState] ?? 0) + 1;
    linkCounts[ticket.matchReason] = (linkCounts[ticket.matchReason] ?? 0) + 1;
    priorityCounts[ticket.priority] =
      (priorityCounts[ticket.priority] ?? 0) + 1;
    for (const supplier of ticket.suppliers) {
      const entry = supplierCounts.get(supplier.id) ?? {
        id: supplier.id,
        name: supplier.name,
        count: 0,
      };
      entry.count++;
      supplierCounts.set(supplier.id, entry);
    }
  }
  const filtered = rows
    .filter((ticket) => matchesFilters(ticket, filters, now))
    .sort(sorters[filters.sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / 50)),
    page = Math.min(filters.page, pages);
  return {
    summary: {
      total: rows.length,
      open: open.length,
      overdue: open.filter((ticket) => ticket.overdue).length,
      pending: open.filter((ticket) => ticket.status === 4).length,
      highPriority: open.filter((ticket) => ticket.priority >= 4).length,
      withoutSla: open.filter((ticket) => !hasSla(ticket)).length,
      slaUnknown: open.filter(
        (ticket) =>
          (ticket.resolutionSlaId > 0 && ticket.resolutionOverdue === null) ||
          (ticket.ownershipSlaId > 0 && ticket.ownershipOverdue === null),
      ).length,
      unlinked: open.filter((ticket) => !ticket.contract).length,
      solved30Days: recentSolved.length,
      averageAgeDays: open.length
        ? Math.round(
            open.reduce(
              (sum, ticket) =>
                sum +
                Math.max(
                  0,
                  (now.getTime() - Date.parse(ticket.openedAt)) / 86400000,
                ),
              0,
            ) / open.length,
          )
        : null,
    },
    groups: [...groups.values()].sort(
      (a, b) => b.open - a.open || b.overdue - a.overdue,
    ),
    categoryGroups: [...categoryGroups.values()].sort(
      (a, b) => b.open - a.open || b.total - a.total,
    ),
    categoryOptions: [...categoryCounts]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) =>
        a.value === CATEGORY_UNASSIGNED
          ? 1
          : b.value === CATEGORY_UNASSIGNED
            ? -1
            : a.value.localeCompare(b.value, "pt-BR"),
      ),
    typeCounts,
    options: {
      roles: roleCounts,
      states: stateCounts,
      sla: slaCounts,
      links: linkCounts,
      priorities: priorityCounts,
      suppliers: [...supplierCounts.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR"),
      ),
    },
    tickets: filtered.slice((page - 1) * 50, page * 50),
    pagination: { page, pages, total: filtered.length },
  };
}
