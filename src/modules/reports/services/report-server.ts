import "server-only";
import { getDatabase } from "@/shared/lib/db/client";
import { getContractService } from "@/shared/lib/integrations/server";
import { municipalToday } from "@/shared/lib/integrations/normalization";
import { createTicketRepository } from "@/modules/tickets/models/ticket-repository";
import { buildTicketRows } from "@/modules/tickets/services/ticket-rows";
import { createReportRepository } from "../models/report-repository";
import { createReportService } from "./report-service";

export function getReportService() {
  const database = getDatabase();
  const tickets = createTicketRepository(database);
  const contracts = getContractService();
  return createReportService(createReportRepository(database), async () => {
    const [captured, catalog, bindings, sync] = await Promise.all([
      tickets.list(),
      contracts.catalog(),
      tickets.bindings(),
      tickets.syncState(),
    ]);
    return {
      rows: buildTicketRows(captured, catalog, bindings, municipalToday()),
      captureAt: sync?.succeededAt?.toISOString() ?? null,
    };
  });
}
