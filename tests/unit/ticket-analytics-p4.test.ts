import { expect, test } from "bun:test";
import { ticketFixture } from "../fixtures/integration-data";
import { buildTicketRows } from "../../src/modules/tickets/services/ticket-rows";
import {
  buildTicketAnalytics,
  previousWindow,
  windowMetrics,
} from "../../src/modules/tickets/services/ticket-analytics";

const rows = buildTicketRows(
  [
    // Aberto há 1 dia, no recorte
    ticketFixture({
      sourceId: 91,
      openedAt: "2026-03-30T12:00:00Z",
      updatedAt: "2026-03-30T12:00:00Z",
      solvedAt: null,
      status: 2,
      priority: 1,
      type: 2,
      groupRoles: ["assigned"],
      category: { id: 1, path: "FORNECEDORES > EMBRAS" },
    }),
    // Aberto há 11 dias, observador
    ticketFixture({
      sourceId: 92,
      openedAt: "2026-03-20T12:00:00Z",
      updatedAt: "2026-03-20T12:00:00Z",
      solvedAt: null,
      status: 2,
      priority: 3,
      type: 2,
      groupRoles: ["observer"],
      category: { id: 1, path: "FORNECEDORES > EMBRAS" },
    }),
    // Aberto antes do recorte, ainda em aberto (44 dias)
    ticketFixture({
      sourceId: 93,
      openedAt: "2026-02-15T12:00:00Z",
      updatedAt: "2026-02-15T12:00:00Z",
      solvedAt: null,
      status: 2,
      priority: 5,
      type: 2,
      groupRoles: ["observer"],
      category: { id: 2, path: "GOVE DIGITAL" },
    }),
    // Muito antigo: 181 dias
    ticketFixture({
      sourceId: 94,
      openedAt: "2025-10-01T12:00:00Z",
      updatedAt: "2025-10-01T12:00:00Z",
      solvedAt: null,
      status: 4,
      priority: 6,
      type: 2,
      groupRoles: ["assigned"],
      category: { id: 3, path: "1DOC INTERNO" },
    }),
    // Aberto e encerrado dentro do recorte
    ticketFixture({
      sourceId: 95,
      openedAt: "2026-03-05T12:00:00Z",
      updatedAt: "2026-03-10T12:00:00Z",
      solvedAt: "2026-03-10T12:00:00Z",
      status: 6,
      priority: 3,
      type: 1,
      groupRoles: ["assigned", "observer"],
      category: { id: 2, path: "GOVE DIGITAL" },
    }),
  ],
  [],
  [],
  "2026-03-31",
);

const analytics = buildTicketAnalytics(rows, {
  granularity: "month",
  from: "2026-03-02",
  to: "2026-03-31",
});

test("P4.1 — aging conta só o que está aberto no fim do recorte", () => {
  expect(analytics.aging.total).toBe(4);
  const byKey = Object.fromEntries(
    analytics.aging.buckets.map((bucket) => [bucket.key, bucket.count]),
  );
  expect(byKey["0-7"]).toBe(1);
  expect(byKey["8-30"]).toBe(1);
  expect(byKey["31-90"]).toBe(1);
  expect(byKey["91-180"]).toBe(0);
  expect(byKey["180+"]).toBe(1);
  expect(analytics.aging.oldest).toBeGreaterThan(180);
});

test("P4.2 — SLA em quatro fatias fecha com as aberturas do recorte", () => {
  const opened = analytics.opened.reduce((sum, value) => sum + value, 0);
  const sliced = analytics.sla.slices.reduce(
    (sum, slice) => sum + slice.count,
    0,
  );
  expect(sliced).toBe(opened);
  expect(analytics.sla.slices).toHaveLength(4);
  const onTime = analytics.sla.slices.find((slice) => slice.key === "on_time");
  const overdue = analytics.sla.slices.find((slice) => slice.key === "overdue");
  expect(analytics.sla.withSla).toBe(
    (onTime?.count ?? 0) + (overdue?.count ?? 0),
  );
  if (analytics.sla.withSla === 0) expect(analytics.sla.compliance).toBeNull();
});

test("P4.3 — composição por papel soma as aberturas de cada mês", () => {
  const perBucket = analytics.composition.role.reduce(
    (acc, group) =>
      group.values.map((value, index) => (acc[index] ?? 0) + value),
    [] as number[],
  );
  expect(perBucket).toEqual(analytics.opened);
  const assigned = analytics.composition.role.find(
    (group) => group.key === "assigned",
  );
  const observer = analytics.composition.role.find(
    (group) => group.key === "observer",
  );
  // 91 e 95 são atribuídos; 92 é observador; 93 (fev) e 94 (2025) ficam fora
  expect(assigned?.values.reduce((sum, value) => sum + value, 0)).toBe(2);
  expect(observer?.values.reduce((sum, value) => sum + value, 0)).toBe(1);
});

test("P4.5 — tipo e categoria respeitam o recorte", () => {
  const types = Object.fromEntries(
    analytics.types.map((group) => [
      group.key,
      group.values.reduce((sum, value) => sum + value, 0),
    ]),
  );
  expect(types["2"]).toBe(2);
  expect(types["1"]).toBe(1);
  const categories = analytics.categories.map((group) => group.label).sort();
  expect(categories).toEqual(["FORNECEDORES > EMBRAS", "GOVE DIGITAL"]);
  expect(analytics.categories.some((group) => group.key === "__outras__")).toBe(
    false,
  );
});

test("P4.4 — período anterior alinhado por dias úteis", () => {
  const previous = previousWindow("2026-03-02", "2026-03-31");
  expect(previous.from).toBe("2026-01-29");
  expect(previous.to).toBe("2026-03-01");
  const businessDays = (from: string, to: string) =>
    windowMetrics(rows, from, to).businessDays;
  expect(businessDays(previous.from, previous.to)).toBe(22);
  expect(businessDays("2026-03-02", "2026-03-31")).toBe(22);
});

test("P4.4 — comparação devolve variações coerentes com as métricas", () => {
  const { current, previous, delta } = analytics.comparison;
  expect(current.opened).toBe(3);
  expect(previous.opened).toBe(1); // só o chamado de fev/2026 no mês anterior
  expect(delta.opened).toBe(current.opened - previous.opened);
  expect(delta.solved).toBe(current.solved - previous.solved);
  expect(current.rate).toBeCloseTo(current.opened / current.businessDays, 6);
});
