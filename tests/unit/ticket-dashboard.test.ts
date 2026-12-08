import { expect, test } from "bun:test";
import { contractFixture, ticketFixture } from "../fixtures/integration-data";
import { prepareTicketDashboard } from "../../src/modules/tickets/services/ticket-dashboard";
import {
  CATEGORY_UNASSIGNED,
  expandPriorityValues,
  matchTicketContract,
  ticketSlaState,
} from "../../src/modules/tickets/services/ticket-policy";
import { parseGlpiDate } from "../../src/modules/tickets/services/glpi-date";
import { parseGlpiEnvironment } from "../../src/modules/tickets/services/glpi-config";
const today = "2026-10-29",
  now = new Date(`${today}T12:00:00Z`);
test("vínculo prioriza contrato explícito e manual, preservando ambiguidades", () => {
  const first = contractFixture(),
    second = contractFixture({ sourceId: "101", number: "002 / 2026" });
  expect(matchTicketContract(ticketFixture(), [first], today).reason).toBe(
    "supplier",
  );
  expect(
    matchTicketContract(ticketFixture(), [first, second], today).reason,
  ).toBe("ambiguous");
  expect(
    matchTicketContract(
      ticketFixture({
        contracts: [{ id: 5, number: "0001/2026", name: "Fictício" }],
      }),
      [first, second],
      today,
    ).contract?.sourceId,
  ).toBe("100");
  expect(
    matchTicketContract(ticketFixture(), [first, second], today, "101").contract
      ?.sourceId,
  ).toBe("101");
  expect(
    matchTicketContract(
      ticketFixture({
        suppliers: [
          { id: 1, name: first.supplierName, document: "99999999000199" },
        ],
      }),
      [first],
      today,
    ).contract,
  ).toBeNull();
});
test("dashboard conta cada chamado uma vez e distingue pendência, sem SLA e fechados", () => {
  const tickets = [
    ticketFixture(),
    ticketFixture({ sourceId: 11, status: 4 }),
    ticketFixture({
      sourceId: 12,
      resolutionSlaId: 0,
      resolutionOverdue: true,
      suppliers: [],
    }),
    ticketFixture({
      sourceId: 13,
      status: 6,
      solvedAt: "2026-10-28T12:00:00Z",
    }),
  ];
  const result = prepareTicketDashboard(
    tickets,
    [contractFixture()],
    [],
    { q: "", status: "open", group: "", page: 1 },
    now,
  );
  expect(result.summary.open).toBe(3);
  expect(result.summary.overdue).toBe(1);
  expect(result.summary.pending).toBe(1);
  expect(result.summary.withoutSla).toBe(1);
  expect(result.summary.solved30Days).toBe(1);
  expect(result.groups.reduce((sum, group) => sum + group.open, 0)).toBe(3);
  expect(result.tickets).toHaveLength(3);
  expect(ticketSlaState(tickets[1])).toBe("pending");
  expect(ticketSlaState(tickets[2])).toBe("not_configured");
});
test("GLPI desabilitado não pede credenciais e datas usam o fuso configurado", () => {
  expect(parseGlpiEnvironment({}).enabled).toBe(false);
  expect(() => parseGlpiEnvironment({ GLPI_APP_TOKEN: "partial" })).toThrow(
    "Configuração GLPI",
  );
  expect(parseGlpiDate("2026-10-29 09:00:00", "America/Sao_Paulo")).toBe(
    "2026-10-29T12:00:00.000Z",
  );
  expect(() =>
    parseGlpiDate("2026-02-31 09:00:00", "America/Sao_Paulo"),
  ).toThrow();
});
test("filtros de categoria usam a subárvore literal e não confundem nomes parecidos", () => {
  const tickets = [
    ticketFixture({
      sourceId: 21,
      category: { id: 1, path: "FORNECEDORES > EMBRAS" },
    }),
    ticketFixture({
      sourceId: 22,
      type: 1,
      category: { id: 2, path: "FORNECEDORES > EMBRAS > 1. Suporte" },
    }),
    // Nome parecido, mas fora da subárvore selecionada.
    ticketFixture({
      sourceId: 23,
      category: { id: 3, path: "FORNECEDORES > EMBRAS2" },
    }),
    // Plataformas distintas: 1DOC e 1DOM não se misturam.
    ticketFixture({ sourceId: 24, category: { id: 4, path: "1DOC INTERNO" } }),
    ticketFixture({ sourceId: 25, type: 1, category: { id: 5, path: "1DOM" } }),
    ticketFixture({ sourceId: 26, category: null }),
  ];
  const base = { q: "", status: "open" as const, group: "", page: 1 };
  const ids = (filters: { category?: string[]; type?: number[] } = {}) =>
    prepareTicketDashboard(tickets, [], [], { ...base, ...filters }, now)
      .tickets.map((ticket) => ticket.sourceId)
      .sort((a, b) => a - b);

  expect(ids({ category: ["FORNECEDORES > EMBRAS"] })).toEqual([21, 22]);
  expect(ids({ category: ["1DOC INTERNO"] })).toEqual([24]);
  expect(ids({ category: ["1DOM"] })).toEqual([25]);
  expect(ids({ category: [CATEGORY_UNASSIGNED] })).toEqual([26]);
  expect(ids({ type: [1] })).toEqual([22, 25]);
  expect(ids({ type: [2] })).toEqual([21, 23, 24, 26]);

  const result = prepareTicketDashboard(tickets, [], [], base, now);
  expect(
    result.categoryGroups.reduce((sum, group) => sum + group.total, 0),
  ).toBe(tickets.length);
  expect(
    result.categoryGroups.find((group) => group.key === CATEGORY_UNASSIGNED)
      ?.title,
  ).toBe("Sem categoria");
  expect(result.typeCounts).toEqual({ incident: 2, request: 4, unknown: 0 });
});
test("filtros de papel, estado, SLA, vínculo e prioridade", () => {
  const tickets = [
    // 31: atribuído e observador, pendente, com atraso no cálculo do GLPI.
    ticketFixture({ sourceId: 31, status: 4 }),
    // 32: apenas observador, em atendimento, dentro do prazo, prioridade baixa.
    ticketFixture({
      sourceId: 32,
      groupRoles: ["observer"],
      priority: 2,
      resolutionOverdue: false,
    }),
    // 33: apenas atribuído, em atendimento, sem SLA configurado.
    ticketFixture({
      sourceId: 33,
      groupRoles: ["assigned"],
      resolutionSlaId: 0,
      ownershipSlaId: 0,
      resolutionOverdue: null,
    }),
    // 34: apenas atribuído, em atendimento, com SLA estourado.
    ticketFixture({ sourceId: 34, groupRoles: ["assigned"] }),
  ];
  const base = { q: "", status: "all" as const, group: "", page: 1 };
  const ids = (
    filters: Parameters<typeof prepareTicketDashboard>[3] extends infer T
      ? Omit<Partial<T>, "q" | "status" | "group" | "page">
      : never,
  ) =>
    prepareTicketDashboard(tickets, [], [], { ...base, ...filters }, now)
      .tickets.map((ticket) => ticket.sourceId)
      .sort((a, b) => a - b);

  // 31 tem os dois papéis: aparece nos dois recortes.
  expect(ids({ role: ["assigned"] })).toEqual([31, 33, 34]);
  expect(ids({ role: ["observer"] })).toEqual([31, 32]);
  expect(ids({ states: [4] })).toEqual([31]);
  // Pendente é suspenso pelo GLPI: não conta como SLA estourado.
  expect(ids({ sla: ["pending"] })).toEqual([31]);
  expect(ids({ sla: ["overdue"] })).toEqual([34]);
  expect(ids({ sla: ["on_time"] })).toEqual([32]);
  expect(ids({ sla: ["not_configured"] })).toEqual([33]);
  expect(ids({ link: ["unassigned"] })).toEqual([31, 32, 33, 34]);
  expect(ids({ priority: [2] })).toEqual([32]);
  expect(ids({ priority: expandPriorityValues(["4+"]) })).toEqual([31, 33, 34]);
  expect(expandPriorityValues(["4+"])).toEqual([4, 5, 6]);
  expect(expandPriorityValues(["3+", "5"])).toEqual([3, 4, 5, 6]);
});
test("filtros de período, inatividade e prazo usam data local e limites inclusivos", () => {
  const tickets = [
    // 41: aberto em 01/10, sem atualização há 39 dias, prazo vencido.
    ticketFixture({ sourceId: 41, updatedAt: "2026-09-20T12:00:00Z" }),
    // 42: aberto em 20/10, atualizado no dia anterior, prazo em 4 dias.
    ticketFixture({
      sourceId: 42,
      openedAt: "2026-10-20T12:00:00Z",
      updatedAt: "2026-10-28T12:00:00Z",
      resolutionDueAt: "2026-11-02T12:00:00Z",
    }),
    // 43: aberto em 02/10, sem prazo de solução.
    ticketFixture({
      sourceId: 43,
      openedAt: "2026-10-02T12:00:00Z",
      resolutionDueAt: null,
    }),
  ];
  const base = { q: "", status: "open" as const, group: "", page: 1 };
  const ids = (filters: { [key: string]: unknown }) =>
    prepareTicketDashboard(
      tickets,
      [],
      [],
      { ...base, ...filters } as Parameters<typeof prepareTicketDashboard>[3],
      now,
    )
      .tickets.map((ticket) => ticket.sourceId)
      .sort((a, b) => a - b);

  // O dia final é inclusivo.
  expect(ids({ openedFrom: "2026-10-01", openedTo: "2026-10-01" })).toEqual([
    41,
  ]);
  expect(ids({ openedFrom: "2026-10-20" })).toEqual([42]);
  // 41 está sem atualização desde 20/09, portanto há mais de 30 dias.
  expect(ids({ stale: 30 })).toEqual([41]);
  expect(ids({ due: ["overdue"] })).toEqual([41]);
  expect(ids({ due: ["7d"] })).toEqual([42]);
  expect(ids({ due: ["none"] })).toEqual([43]);

  const sorted = prepareTicketDashboard(tickets, [], [], {
    ...base,
    sort: "opened_desc",
  });
  expect(sorted.tickets.map((ticket) => ticket.sourceId)).toEqual([42, 43, 41]);
});
test("busca numérica aceita número do chamado e CNPJ, e o resumo não muda com filtros", () => {
  const tickets = [
    ticketFixture({ sourceId: 51 }),
    ticketFixture({
      sourceId: 52,
      suppliers: [{ id: 9, name: "Outra Empresa", document: "98765432000155" }],
    }),
  ];
  const base = { q: "", status: "open" as const, group: "", page: 1 };
  const found = (q: string) =>
    prepareTicketDashboard(tickets, [], [], { ...base, q }, now).tickets.map(
      (ticket) => ticket.sourceId,
    );

  expect(found("#51")).toEqual([51]);
  expect(found("51")).toEqual([51]);
  expect(found("98765432000155")).toEqual([52]);
  expect(found("inexistente")).toEqual([]);

  const filtered = prepareTicketDashboard(
    tickets,
    [],
    [],
    { ...base, q: "51" },
    now,
  );
  expect(filtered.summary.total).toBe(2);
  expect(filtered.summary.open).toBe(2);
});
