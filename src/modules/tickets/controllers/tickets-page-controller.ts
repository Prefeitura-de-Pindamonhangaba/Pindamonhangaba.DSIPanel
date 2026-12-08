import { requirePageAccess } from "@/modules/auth/controllers/access-controller";
import { canAccess } from "@/modules/auth/services/access-service";
import { getTicketService } from "@/shared/lib/integrations/server";
import { baseFiltersSchema } from "../services/ticket-filters";
export async function getTicketsPageController(search: unknown) {
  const principal = await requirePageAccess("dashboard:read");
  // O schema é o mesmo das análises e nunca falha: cada campo cai no padrão.
  const filters = baseFiltersSchema.parse(search);
  return {
    ...(await getTicketService().dashboard(filters)),
    filters,
    userName: principal.name,
    canManage: canAccess(principal, "integrations:manage"),
    canReports: canAccess(principal, "reports:read"),
  };
}
