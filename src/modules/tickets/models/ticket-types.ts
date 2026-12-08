export interface TicketSupplier {
  id: number;
  name: string;
  document: string | null;
}
export interface GlpiContract {
  id: number;
  number: string;
  name: string;
}
/** Caminho completo da categoria ITIL, como o GLPI devolve em FORNECEDORES > EMBRAS. */
export interface TicketCategory {
  id: number;
  path: string;
}
export interface DsiTicket {
  sourceId: number;
  title: string;
  status: number;
  priority: number;
  /** 1 incidente, 2 requisição. Ausente nas capturas anteriores a esta versão. */
  type?: 1 | 2;
  /** Categoria ITIL. Ausente nas capturas anteriores a esta versão. */
  category?: TicketCategory | null;
  openedAt: string;
  updatedAt: string;
  solvedAt: string | null;
  resolutionDueAt: string | null;
  ownershipDueAt: string | null;
  resolutionSlaId: number;
  ownershipSlaId: number;
  resolutionOverdue: boolean | null;
  ownershipOverdue: boolean | null;
  groupRoles: ("assigned" | "observer")[];
  suppliers: TicketSupplier[];
  contracts: GlpiContract[];
  url: string;
}
