import type { DsiTicket } from "../models/ticket-types";
import type { MunicipalContract } from "@/modules/contracts/models/contract-types";
import {
  isSlaOverdue,
  matchTicketContract,
  ticketSlaState,
} from "./ticket-policy";

/** Linha da fila: o chamado capturado mais os campos derivados na leitura. */
export interface TicketRow extends DsiTicket {
  contract: {
    sourceId: string;
    number: string;
    supplierName: string;
  } | null;
  matchReason: "manual" | "glpi" | "supplier" | "ambiguous" | "unassigned";
  manualContract: string | null;
  overdue: boolean;
  slaState: "overdue" | "on_time" | "pending" | "not_configured" | "unknown";
  groupKey: string;
  categoryTitle: string | null;
  ticketType: 1 | 2 | null;
}

export function buildTicketRows(
  tickets: DsiTicket[],
  catalog: MunicipalContract[],
  bindings: { ticketId: number; contractSourceId: string }[],
  today: string,
): TicketRow[] {
  const manual = new Map(
    bindings.map((binding) => [binding.ticketId, binding.contractSourceId]),
  );
  return tickets.map((ticket) => {
    const match = matchTicketContract(
      ticket,
      catalog,
      today,
      manual.get(ticket.sourceId),
    );
    const groupKey = match.contract
      ? `contract:${match.contract.sourceId}`
      : ticket.suppliers.length
        ? `supplier:${ticket.suppliers
            .map((supplier) => supplier.id)
            .sort((a, b) => a - b)
            .join(",")}`
        : "unassigned";
    const categoryTitle = ticket.category
      ? ticket.category.path || `Categoria #${ticket.category.id}`
      : null;
    return {
      ...ticket,
      contract: match.contract
        ? {
            sourceId: match.contract.sourceId,
            number: match.contract.number,
            supplierName: match.contract.supplierName,
          }
        : null,
      matchReason: match.reason,
      manualContract: manual.get(ticket.sourceId) ?? null,
      overdue: isSlaOverdue(ticket),
      slaState: ticketSlaState(ticket),
      groupKey,
      categoryTitle,
      ticketType: ticket.type ?? null,
    };
  });
}
