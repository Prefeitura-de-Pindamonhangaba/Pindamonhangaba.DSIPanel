import { expect, test } from "bun:test";
import { ticketFixture } from "../fixtures/integration-data";
import {
  buildTicketAnalytics,
  businessDaysBetween,
  defaultWindow,
  quantile,
} from "../../src/modules/tickets/services/ticket-analytics";
import { buildTicketRows } from "../../src/modules/tickets/services/ticket-rows";

const rows = buildTicketRows(
  [
    // Aberto em janeiro e ainda em aberto.
    ticketFixture({ sourceId: 61, openedAt: "2026-01-10T12:00:00Z" }),
    // Aberto e encerrado em fevereiro.
    ticketFixture({
      sourceId: 62,
      status: 6,
      openedAt: "2026-02-05T12:00:00Z",
      updatedAt: "2026-02-10T12:00:00Z",
    }),
    // Aberto antes do recorte e encerrado dentro dele.
    ticketFixture({
      sourceId: 63,
      status: 6,
      openedAt: "2025-12-20T12:00:00Z",
      updatedAt: "2026-01-15T12:00:00Z",
    }),
  ],
  [],
  [],
  "2026-03-31",
);
// solvedAt não vem da fixture: preenche para o teste de encerramento.
const withSolved = rows.map((row) =>
  row.sourceId === 62
    ? { ...row, solvedAt: "2026-02-10T12:00:00Z" }
    : row.sourceId === 63
      ? { ...row, solvedAt: "2026-01-15T12:00:00Z" }
      : row,
);

test("dias úteis contam de segunda a sexta, sem feriados", () => {
  // Outubro de 2026 começa em uma quinta e termina em um sábado.
  expect(businessDaysBetween("2026-10-01", "2026-10-31")).toBe(22);
  expect(businessDaysBetween("2026-10-03", "2026-10-04")).toBe(0);
  expect(businessDaysBetween("2026-10-05", "2026-10-05")).toBe(1);
});

test("quantil interpola linearmente", () => {
  expect(quantile([], 0.5)).toBeNull();
  expect(quantile([5], 0.9)).toBe(5);
  expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  expect(quantile([1, 2, 3, 4], 0.9)).toBeCloseTo(3.7, 5);
});

test("série mensal conta eventos na janela e acumula backlog com todo o histórico", () => {
  const analytics = buildTicketAnalytics(withSolved, {
    granularity: "month",
    from: "2026-01-01",
    to: "2026-03-31",
  });

  expect(analytics.buckets.map((bucket) => bucket.label)).toEqual([
    "jan/26",
    "fev/26",
    "mar/26",
  ]);
  // O chamado 63 foi aberto antes da janela: não conta como abertura em janeiro.
  expect(analytics.opened).toEqual([1, 1, 0]);
  expect(analytics.solved).toEqual([1, 1, 0]);
  // Backlog usa o histórico completo: 63 entra na conta (aberto em dezembro).
  expect(analytics.backlog).toEqual([1, 1, 1]);
  expect(analytics.businessDays).toEqual([22, 20, 22]);
  expect(analytics.rate[0]).toBeCloseTo(1 / 22, 10);
  expect(analytics.totals.opened).toBe(2);
  expect(analytics.totals.solved).toBe(2);
  expect(analytics.totals.p50).toBeCloseTo(15.5, 5);
  expect(analytics.totals.backlog).toBe(1);
});

test("mapa de calor usa o fuso do município", () => {
  const analytics = buildTicketAnalytics(withSolved, {
    granularity: "month",
    from: "2026-01-01",
    to: "2026-03-31",
  });
  // 05/02/2026 12:00Z é quinta-feira 09:00 em America/Sao_Paulo.
  expect(analytics.heatmap.rows[3]).toBe("qui");
  expect(analytics.heatmap.matrix[3][9]).toBe(1);
  // 10/01/2026 12:00Z é sábado 09:00 local: sábado é a sexta linha.
  expect(analytics.heatmap.matrix[5][9]).toBe(1);
  expect(analytics.heatmap.max).toBe(1);
});

test("referência usa a mediana dos oito baldes anteriores", () => {
  const analytics = buildTicketAnalytics(withSolved, {
    granularity: "month",
    from: "2025-06-01",
    to: "2026-03-31",
  });
  // Os três primeiros baldes não têm histórico suficiente para referência.
  expect(analytics.reference.slice(0, 3)).toEqual([null, null, null]);
  expect(analytics.reference[8]).not.toBeNull();
});

test("janela padrão cobre onze meses fechados mais o mês corrente", () => {
  const window = defaultWindow(new Date("2026-12-04T12:00:00Z"));
  expect(window.to).toBe("2026-12-04");
  expect(window.from).toBe("2026-01-01");
});
