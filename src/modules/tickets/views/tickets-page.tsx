import Link from "next/link";
import type { getTicketsPageController } from "../controllers/tickets-page-controller";
import { CATEGORY_UNASSIGNED } from "../services/ticket-policy";
import { PanelShell } from "@/shared/components/panel-shell";
import { SyncStatus } from "@/shared/components/sync-status";
import { IntegrationSyncButton } from "@/shared/components/integration-sync-button";
import { TicketContractForm } from "./ticket-contract-form";
const STATUS: Record<number, string> = {
  1: "Novo",
  2: "Em atendimento",
  3: "Planejado",
  4: "Pendente",
  5: "Solucionado",
  6: "Fechado",
};
const TYPE: Record<number, string> = {
  1: "Incidente",
  2: "Requisição",
};
const ROLE: Record<string, string> = {
  assigned: "atribuído",
  observer: "observador",
};
const STATUS_FILTER: Record<string, string> = {
  open: "abertos",
  overdue: "abertos com SLA estourado",
  all: "todos",
};
const SLA_FILTER: Record<string, string> = {
  overdue: "estourado",
  on_time: "dentro do prazo",
  pending: "pendente/suspenso",
  not_configured: "sem SLA",
  unknown: "cálculo indisponível",
};
const DUE: Record<string, string> = {
  overdue: "vencido",
  today: "vence hoje",
  "7d": "vence em 7 dias",
  none: "sem prazo",
};
const SORT: Record<string, string> = {
  urgency: "urgência",
  opened_asc: "abertura mais antiga",
  opened_desc: "abertura mais recente",
  updated_asc: "sem movimento há mais tempo",
  due_asc: "prazo de solução",
  priority_desc: "prioridade",
};
const PRIORITY: Record<number, string> = {
  1: "Muito baixa",
  2: "Baixa",
  3: "Média",
  4: "Alta",
  5: "Muito alta",
  6: "Crítica",
};
const SLA = {
  overdue: "SLA estourado",
  on_time: "Dentro do prazo",
  pending: "Pendente / suspenso",
  not_configured: "Sem SLA",
  unknown: "Cálculo indisponível",
};
const MATCH = {
  manual: "Vínculo manual",
  glpi: "Contrato no GLPI",
  supplier: "Fornecedor com contrato único",
  ambiguous: "Contrato ambíguo",
  unassigned: "Sem vínculo",
};
const formatDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
export function TicketsPage({
  data,
}: {
  data: Awaited<ReturnType<typeof getTicketsPageController>>;
}) {
  const captured = Boolean(data.sync?.succeededAt);
  const value = (number: number | null) => (captured ? (number ?? "—") : "—");
  function filtersUrl(
    options: { page?: number; omit?: string; omitValue?: string } = {},
  ) {
    const query = new URLSearchParams();
    const add = (key: string, value?: string) => {
      if (!value) return;
      if (
        key === options.omit &&
        (!options.omitValue || options.omitValue === value)
      )
        return;
      query.append(key, value);
    };
    add("q", data.filters.q);
    add("status", data.filters.status);
    add("group", data.filters.group);
    for (const category of data.filters.category) add("category", category);
    for (const type of data.filters.type) add("type", String(type));
    for (const role of data.filters.role) add("role", role);
    for (const state of data.filters.states) add("states", String(state));
    for (const sla of data.filters.sla) add("sla", sla);
    for (const link of data.filters.link) add("link", link);
    for (const supplier of data.filters.supplier)
      add("supplier", String(supplier));
    for (const priority of data.filters.priority)
      add("priority", String(priority));
    add("openedFrom", data.filters.openedFrom);
    add("openedTo", data.filters.openedTo);
    add("stale", data.filters.stale ? String(data.filters.stale) : "");
    for (const due of data.filters.due) add("due", due);
    if (data.filters.sort !== "urgency") add("sort", data.filters.sort);
    if (options.page) query.set("page", String(options.page));
    return `/tickets?${query}`;
  }
  const pageUrl = (page: number) => filtersUrl({ page });
  const withoutCategory = data.categoryOptions.find(
    (option) => option.value === CATEGORY_UNASSIGNED,
  );
  const supplierName = (id: number) =>
    data.options.suppliers.find((option) => option.id === id)?.name ?? `#${id}`;
  const chips: { key: string; value: string; label: string }[] = [];
  const chip = (key: string, value: string | undefined, label: string) => {
    if (value) chips.push({ key, value, label });
  };
  chip("q", data.filters.q, `Busca: ${data.filters.q}`);
  if (data.filters.status !== "open")
    chip("status", data.filters.status, STATUS_FILTER[data.filters.status]);
  chip(
    "group",
    data.filters.group,
    data.groups.find((group) => group.key === data.filters.group)?.title ??
      "Contrato / fornecedor",
  );
  for (const type of data.filters.type)
    chip("type", String(type), `Tipo: ${TYPE[type]}`);
  for (const category of data.filters.category)
    chip(
      "category",
      category,
      category === CATEGORY_UNASSIGNED
        ? "Categoria: sem categoria"
        : `Categoria: ${category}`,
    );
  for (const role of data.filters.role)
    chip("role", role, `Papel do DSI: ${ROLE[role]}`);
  for (const state of data.filters.states)
    chip("states", String(state), `Situação: ${STATUS[state] ?? state}`);
  for (const sla of data.filters.sla)
    chip("sla", sla, `SLA: ${SLA_FILTER[sla]}`);
  for (const link of data.filters.link)
    chip("link", link, `Vínculo: ${MATCH[link]}`);
  for (const supplier of data.filters.supplier)
    chip("supplier", String(supplier), `Fornecedor: ${supplierName(supplier)}`);
  for (const priority of data.filters.priority)
    chip(
      "priority",
      String(priority),
      `Prioridade: ${PRIORITY[priority] ?? priority}`,
    );
  if (data.filters.openedFrom)
    chip(
      "openedFrom",
      data.filters.openedFrom,
      `Aberto de: ${formatDate(`${data.filters.openedFrom}T12:00:00Z`)}`,
    );
  if (data.filters.openedTo)
    chip(
      "openedTo",
      data.filters.openedTo,
      `Aberto até: ${formatDate(`${data.filters.openedTo}T12:00:00Z`)}`,
    );
  if (data.filters.stale)
    chip(
      "stale",
      String(data.filters.stale),
      `Sem movimento: ${data.filters.stale} dias`,
    );
  for (const due of data.filters.due)
    chip("due", due, `Prazo de solução: ${DUE[due]}`);
  return (
    <PanelShell
      title="Chamados do DSI"
      active="tickets"
      userName={data.userName}
      canReports={data.canReports}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPERAÇÃO E NÍVEIS DE SERVIÇO</p>
          <h1>Chamados do DSI</h1>
        </div>
        {data.canManage && data.configured && (
          <IntegrationSyncButton source="glpi" />
        )}
      </div>
      <p className="page-introduction">
        Grupo {data.groupName}
        {data.groupId ? ` (#${data.groupId})` : ""} como atribuído ou
        observador. Cada chamado é contado uma única vez. A captura respeita as
        permissões da conta de integração.
      </p>
      <SyncStatus sync={data.sync} source="GLPI" />
      {(!data.configured || data.configurationError) && (
        <div className="integration-notice" role="status">
          <strong>Integração GLPI aguardando configuração</strong>
          <p>
            Solicite ao DSI a configuração das credenciais da API e das
            permissões da conta de integração. Os indicadores aparecerão após a
            primeira captura válida.
          </p>
        </div>
      )}
      <div className="metric-grid ticket-metrics">
        {[
          [
            "Chamados abertos",
            data.summary.open,
            "Novos, em atendimento, planejados e pendentes",
          ],
          [
            "SLA estourado",
            data.summary.overdue,
            "Abertos com atraso de atendimento ou solução",
          ],
          ["Pendentes", data.summary.pending, "Aguardando uma ação ou retorno"],
          [
            "Prioridade alta ou maior",
            data.summary.highPriority,
            "Chamados abertos que exigem atenção",
          ],
          [
            "Abertos sem contrato",
            data.summary.unlinked,
            "Inclui associações ausentes ou ambíguas",
          ],
          [
            "Solucionados em 30 dias",
            data.summary.solved30Days,
            "Solucionados ou fechados no período",
          ],
        ].map(([label, count, help]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value(count as number)}</strong>
            <small>{help}</small>
          </article>
        ))}
      </div>
      {captured && (
        <p className="metric-footnote">
          Idade média dos abertos: {data.summary.averageAgeDays ?? "—"} dias ·
          Sem SLA configurado: {data.summary.withoutSla} · Cálculo de SLA
          indisponível: {data.summary.slaUnknown}. Os prazos e atrasos refletem
          o cálculo do GLPI na última captura, incluindo suas regras de
          suspensão.
        </p>
      )}
      <section className="ticket-groups">
        <div className="section-heading">
          <div>
            <h2>Por contrato e fornecedor</h2>
            <p>
              Associações ambíguas permanecem no fornecedor até conferência.
            </p>
          </div>
        </div>
        {data.groups.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Contrato / fornecedor</th>
                  <th>Abertos</th>
                  <th>SLA estourado</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {data.groups.map((group) => (
                  <tr key={group.key}>
                    <td>
                      <Link
                        href={`/tickets?group=${encodeURIComponent(group.key)}&status=open`}
                      >
                        {group.title}
                      </Link>
                      {group.supplier && group.supplier !== group.title && (
                        <small>{group.supplier}</small>
                      )}
                    </td>
                    <td>{group.open}</td>
                    <td>
                      <span
                        className={group.overdue ? "overdue-count" : undefined}
                      >
                        {group.overdue}
                      </span>
                    </td>
                    <td>{group.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <p>
              {captured
                ? "Nenhum chamado do grupo na captura atual."
                : "Nenhuma captura de chamados disponível."}
            </p>
          </div>
        )}
      </section>
      <section className="ticket-groups">
        <div className="section-heading">
          <div>
            <h2>Por categoria (ITIL)</h2>
            <p>
              Caminho informado no GLPI, sem normalização. Cada chamado é
              contado uma única vez; a soma dos totais corresponde à captura.
            </p>
          </div>
        </div>
        {data.categoryGroups.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th>Abertos</th>
                  <th>SLA estourado</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {data.categoryGroups.map((group) => (
                  <tr key={group.key}>
                    <td>
                      <Link
                        href={`/tickets?category=${encodeURIComponent(group.key)}&status=open`}
                      >
                        {group.title}
                      </Link>
                    </td>
                    <td>{group.open}</td>
                    <td>
                      <span
                        className={group.overdue ? "overdue-count" : undefined}
                      >
                        {group.overdue}
                      </span>
                    </td>
                    <td>{group.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <p>
              {captured
                ? "Nenhuma categoria na captura atual. Atualize os dados para capturar tipo e categoria."
                : "Nenhuma captura de chamados disponível."}
            </p>
          </div>
        )}
      </section>
      <section className="tickets-section">
        <div className="section-heading">
          <div>
            <h2>Fila de chamados</h2>
            <p>Prioridade para atrasos de SLA e chamados mais urgentes.</p>
          </div>
        </div>
        <form action="/tickets" className="ticket-filters">
          <div>
            <label htmlFor="ticket-query">
              Buscar chamado, fornecedor ou contrato
            </label>
            <input
              id="ticket-query"
              name="q"
              defaultValue={data.filters.q}
              maxLength={120}
              placeholder="Número ou palavra-chave"
            />
          </div>
          <div>
            <label htmlFor="ticket-status">Situação</label>
            <select
              id="ticket-status"
              name="status"
              defaultValue={data.filters.status}
            >
              <option value="open">Abertos</option>
              <option value="overdue">Abertos com SLA estourado</option>
              <option value="all">Todos os capturados</option>
            </select>
          </div>
          <div>
            <label htmlFor="ticket-group">Contrato / fornecedor</label>
            <select
              id="ticket-group"
              name="group"
              defaultValue={data.filters.group}
            >
              <option value="">Todos</option>
              {data.groups.map((group) => (
                <option key={group.key} value={group.key}>
                  {group.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ticket-type">Tipo</label>
            <select
              id="ticket-type"
              name="type"
              defaultValue={
                data.filters.type.length ? String(data.filters.type[0]) : ""
              }
            >
              <option value="">Todos</option>
              <option value="1">Incidente ({data.typeCounts.incident})</option>
              <option value="2">Requisição ({data.typeCounts.request})</option>
            </select>
          </div>
          <div>
            <label htmlFor="ticket-category">Categoria</label>
            <select
              id="ticket-category"
              name="category"
              defaultValue={data.filters.category[0] ?? ""}
            >
              <option value="">Todas</option>
              {data.categoryOptions
                .filter((option) => option.value !== CATEGORY_UNASSIGNED)
                .map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value} ({option.count})
                  </option>
                ))}
              <option value={CATEGORY_UNASSIGNED}>
                Sem categoria ({withoutCategory?.count ?? 0})
              </option>
            </select>
          </div>
          <button type="submit">Filtrar</button>
          <details className="ticket-filters-more">
            <summary>Mais filtros</summary>
            <div className="filter-grid">
              <div>
                <label htmlFor="ticket-role">Papel do DSI</label>
                <select
                  id="ticket-role"
                  name="role"
                  defaultValue={data.filters.role[0] ?? ""}
                >
                  <option value="">Atribuído ou observador</option>
                  <option value="assigned">
                    Atribuído ({data.options.roles.assigned})
                  </option>
                  <option value="observer">
                    Observador ({data.options.roles.observer})
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor="ticket-states">Situação detalhada</label>
                <select
                  id="ticket-states"
                  name="states"
                  defaultValue={
                    data.filters.states.length
                      ? String(data.filters.states[0])
                      : ""
                  }
                >
                  <option value="">Todas</option>
                  {[1, 2, 3, 4, 5, 6].map((state) => (
                    <option key={state} value={state}>
                      {STATUS[state]} ({data.options.states[state] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-sla">SLA</label>
                <select
                  id="ticket-sla"
                  name="sla"
                  defaultValue={data.filters.sla[0] ?? ""}
                >
                  <option value="">Todos</option>
                  {Object.entries(SLA_FILTER).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label} ({data.options.sla[value] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-link">Vínculo contratual</label>
                <select
                  id="ticket-link"
                  name="link"
                  defaultValue={data.filters.link[0] ?? ""}
                >
                  <option value="">Todos</option>
                  {Object.entries(MATCH).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label} ({data.options.links[value] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-supplier">Fornecedor</label>
                <select
                  id="ticket-supplier"
                  name="supplier"
                  defaultValue={
                    data.filters.supplier.length
                      ? String(data.filters.supplier[0])
                      : ""
                  }
                >
                  <option value="">Todos</option>
                  {data.options.suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name} ({supplier.count})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-priority">Prioridade</label>
                <select
                  id="ticket-priority"
                  name="priority"
                  defaultValue={
                    data.filters.priority.length === 1
                      ? String(data.filters.priority[0])
                      : ""
                  }
                >
                  <option value="">Todas</option>
                  <option value="4+">
                    Alta ou maior (
                    {[4, 5, 6].reduce(
                      (sum, priority) =>
                        sum + (data.options.priorities[priority] ?? 0),
                      0,
                    )}
                    )
                  </option>
                  {[1, 2, 3, 4, 5, 6].map((priority) => (
                    <option key={priority} value={priority}>
                      {PRIORITY[priority]} (
                      {data.options.priorities[priority] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-opened-from">Aberto de</label>
                <input
                  id="ticket-opened-from"
                  type="date"
                  name="openedFrom"
                  defaultValue={data.filters.openedFrom ?? ""}
                />
              </div>
              <div>
                <label htmlFor="ticket-opened-to">Aberto até</label>
                <input
                  id="ticket-opened-to"
                  type="date"
                  name="openedTo"
                  defaultValue={data.filters.openedTo ?? ""}
                />
              </div>
              <div>
                <label htmlFor="ticket-stale">Sem movimentação</label>
                <select
                  id="ticket-stale"
                  name="stale"
                  defaultValue={
                    data.filters.stale ? String(data.filters.stale) : ""
                  }
                >
                  <option value="">Qualquer</option>
                  {[7, 15, 30, 60, 90].map((days) => (
                    <option key={days} value={days}>
                      Há {days} dias ou mais
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-due">Prazo de solução</label>
                <select
                  id="ticket-due"
                  name="due"
                  defaultValue={data.filters.due[0] ?? ""}
                >
                  <option value="">Qualquer</option>
                  {Object.entries(DUE).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ticket-sort">Ordenar por</label>
                <select
                  id="ticket-sort"
                  name="sort"
                  defaultValue={data.filters.sort}
                >
                  {Object.entries(SORT).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </details>
        </form>
        {chips.length > 0 && (
          <div className="filter-chips">
            {chips.map((item) => (
              <Link
                key={`${item.key}-${item.value}`}
                href={filtersUrl({ omit: item.key, omitValue: item.value })}
                title="Remover este filtro"
              >
                {item.label} ×
              </Link>
            ))}
            <Link href="/tickets" className="clear">
              Limpar filtros
            </Link>
          </div>
        )}
        {data.tickets.length ? (
          <div className="table-scroll">
            <table className="tickets-table">
              <thead>
                <tr>
                  <th>Chamado</th>
                  <th>Situação / prioridade</th>
                  <th>Contrato / fornecedor</th>
                  <th>SLA / prazo de solução</th>
                </tr>
              </thead>
              <tbody>
                {data.tickets.map((ticket) => (
                  <tr key={ticket.sourceId}>
                    <td>
                      <a
                        href={ticket.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        #{ticket.sourceId} · {ticket.title}
                      </a>
                      <small>Aberto em {formatDate(ticket.openedAt)}</small>
                      <small>
                        DSI:{" "}
                        {ticket.groupRoles
                          .map((role) =>
                            role === "assigned" ? "atribuído" : "observador",
                          )
                          .join(" e ")}
                      </small>
                      {ticket.ticketType && (
                        <small>{TYPE[ticket.ticketType]}</small>
                      )}
                      <small>{ticket.categoryTitle ?? "Sem categoria"}</small>
                    </td>
                    <td>
                      <span className="status-badge">
                        {STATUS[ticket.status]}
                      </span>
                      <small>{PRIORITY[ticket.priority]}</small>
                    </td>
                    <td>
                      {ticket.contract ? (
                        <Link
                          href={`/contracts?q=${encodeURIComponent(ticket.contract.number)}`}
                        >
                          Contrato {ticket.contract.number}
                        </Link>
                      ) : (
                        <span>
                          {ticket.suppliers
                            .map((supplier) => supplier.name)
                            .join(" / ") || "Sem fornecedor atribuído"}
                        </span>
                      )}
                      <small>{MATCH[ticket.matchReason]}</small>
                      {data.canManage && (
                        <TicketContractForm
                          ticketId={ticket.sourceId}
                          current={ticket.manualContract}
                          options={data.contractOptions}
                        />
                      )}
                    </td>
                    <td>
                      <span className={`sla-badge sla-${ticket.slaState}`}>
                        {SLA[ticket.slaState]}
                      </span>
                      <small>{formatDate(ticket.resolutionDueAt)}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <p>
              {captured
                ? "Nenhum chamado corresponde aos filtros."
                : "Aguardando configuração e primeira sincronização do GLPI."}
            </p>
          </div>
        )}
        <div className="pagination">
          <span>
            {data.pagination.total} chamados · Página {data.pagination.page} de{" "}
            {data.pagination.pages}
          </span>
          <div>
            {data.pagination.page > 1 && (
              <Link href={pageUrl(data.pagination.page - 1)}>Anterior</Link>
            )}
            {data.pagination.page < data.pagination.pages && (
              <Link href={pageUrl(data.pagination.page + 1)}>Próxima</Link>
            )}
          </div>
        </div>
      </section>
    </PanelShell>
  );
}
