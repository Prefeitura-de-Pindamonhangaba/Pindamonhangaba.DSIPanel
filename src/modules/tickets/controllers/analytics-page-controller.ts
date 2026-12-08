import { z } from "zod";
import { requirePageAccess } from "@/modules/auth/controllers/access-controller";
import { canAccess } from "@/modules/auth/services/access-service";
import { getTicketService } from "@/shared/lib/integrations/server";
import { baseFiltersSchema } from "../services/ticket-filters";

// Mesmo recorte da fila, mais a granularidade; paginação não se aplica e o
// padrão de situação é "todos", porque a análise conta aberturas e encerramentos.
const analyticsFiltersSchema = baseFiltersSchema
  .omit({ page: true, sort: true })
  .extend({
    status: z.enum(["open", "all", "overdue"]).default("all").catch("all"),
    granularity: z
      .enum(["day", "week", "month"])
      .default("month")
      .catch("month"),
  });

export async function getAnalyticsPageController(search: unknown) {
  const principal = await requirePageAccess("dashboard:read");
  const filters = analyticsFiltersSchema.parse(search);
  return {
    ...(await getTicketService().analytics(filters)),
    filters,
    userName: principal.name,
    canReports: canAccess(principal, "reports:read"),
  };
}
