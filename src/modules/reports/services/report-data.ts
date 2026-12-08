import { municipalDate } from "@/shared/lib/integrations/normalization";
import { buildTicketAnalytics } from "@/modules/tickets/services/ticket-analytics";
import { quantile } from "@/modules/tickets/services/ticket-analytics";
import type { TicketRow } from "@/modules/tickets/services/ticket-rows";
import type { ReportSnapshot, ReportWindow } from "../models/report-types";

const UNCATEGORIZED = "Sem categoria";

/**
 * Congela os números que aparecem nos blocos de dados do relatório.
 * Função pura: recebe as linhas já derivadas e a janela, devolve o snapshot.
 */
export function buildReportSnapshot(
  rows: TicketRow[],
  input: { window: ReportWindow; captureAt: string | null; now?: Date },
): ReportSnapshot {
  const { window } = input;
  const now = input.now ?? new Date();
  const opened = (row: TicketRow) => municipalDate(row.openedAt);
  const solvedDate = (row: TicketRow) =>
    row.solvedAt ? municipalDate(row.solvedAt) : null;
  const inWindow = (date: string | null) =>
    date !== null && date >= window.from && date <= window.to;

  // Recorte do relatório: chamados abertos no período.
  const scoped = rows.filter((row) => inWindow(opened(row)));
  // Encerramentos contam pela data de solução, inclusive de chamados abertos antes.
  const solvedInWindow = rows.filter((row) => inWindow(solvedDate(row)));

  const backlogAtEnd = (set: TicketRow[]) =>
    set.filter((row) => {
      if (opened(row) > window.to) return false;
      const solved = solvedDate(row);
      return solved === null || solved > window.to;
    }).length;

  const durations = (set: TicketRow[]) =>
    set
      .map((row) => {
        if (!row.solvedAt) return null;
        const start = new Date(row.openedAt).getTime();
        const end = new Date(row.solvedAt).getTime();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
          return null;
        return Math.round(((end - start) / 86_400_000) * 10) / 10;
      })
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);

  const analytics = buildTicketAnalytics(rows, {
    granularity: "month",
    from: window.from,
    to: window.to,
  });

  const groups = new Map<
    string,
    {
      opened: number;
      solved: number;
      backlog: number;
      durations: number[];
      slaOverdue: number;
    }
  >();
  const groupOf = (path: string | null) => {
    const key = path ?? UNCATEGORIZED;
    let group = groups.get(key);
    if (!group) {
      group = { opened: 0, solved: 0, backlog: 0, durations: [], slaOverdue: 0 };
      groups.set(key, group);
    }
    return group;
  };

  for (const row of scoped) {
    const group = groupOf(row.categoryTitle);
    group.opened += 1;
    if (row.solvedAt) group.durations.push(...durations([row]));
    const solved = solvedDate(row);
    if (solved === null || solved > window.to) group.backlog += 1;
    if (row.status !== 5 && row.status !== 6 && row.slaState === "overdue")
      group.slaOverdue += 1;
  }
  for (const row of solvedInWindow) groupOf(row.categoryTitle).solved += 1;

  const categories = [...groups.entries()]
    .map(([path, group]) => ({
      path,
      opened: group.opened,
      solved: group.solved,
      backlog: group.backlog,
      p50: quantile([...group.durations].sort((a, b) => a - b), 0.5),
      slaOverdue: group.slaOverdue,
    }))
    .sort((a, b) => b.opened - a.opened || a.path.localeCompare(b.path, "pt-BR"));

  const overdueOpen = scoped.filter(
    (row) => row.status !== 5 && row.status !== 6 && row.slaState === "overdue",
  ).length;

  return {
    generatedAt: now.toISOString(),
    captureAt: input.captureAt,
    window,
    totals: {
      tickets: scoped.length,
      opened: analytics.totals.opened,
      solved: analytics.totals.solved,
      backlog: backlogAtEnd(rows),
      p50: analytics.totals.p50,
      p90: analytics.totals.p90,
      businessDays: analytics.totals.businessDays,
      slaOverdue: overdueOpen,
    },
    categories,
    series: {
      labels: analytics.buckets.map((bucket) => bucket.label),
      opened: analytics.opened,
      solved: analytics.solved,
      backlog: analytics.backlog,
    },
    tickets: scoped
      .slice()
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .map((row) => ({
        number: row.sourceId,
        category: row.categoryTitle,
        type: row.ticketType,
        openedAt: opened(row),
        solvedAt: solvedDate(row),
        status: row.status,
        slaState: row.slaState,
      })),
    options: {
      categories: [...new Set(rows.map((row) => row.categoryTitle).filter(Boolean) as string[])].sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      ),
    },
  };
}
