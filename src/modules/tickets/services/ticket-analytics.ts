import {
  municipalDate,
  municipalToday,
} from "@/shared/lib/integrations/normalization";
import type { TicketFilters } from "./ticket-filters";
import type { TicketRow } from "./ticket-rows";

export type Granularity = "day" | "week" | "month";

export interface AnalyticsBucket {
  key: string;
  label: string;
  /** Primeiro dia do balde, AAAA-MM-DD. */
  start: string;
  /** Último dia do balde, AAAA-MM-DD. */
  end: string;
}

/** Faixa de idade do backlog (P4.1). */
export interface AgingBucket {
  key: string;
  label: string;
  count: number;
}

/** Fatia de conformidade de SLA (P4.2). */
export interface SlaSlice {
  key: string;
  label: string;
  count: number;
}

/** Série por categoria, mês a mês (P4.3 e P4.5). */
export interface CompositionSeries {
  key: string;
  label: string;
  values: number[];
}

/** Métricas de um recorte, usadas na comparação entre períodos (P4.4). */
export interface WindowMetrics {
  opened: number;
  solved: number;
  businessDays: number;
  rate: number;
  p50: number | null;
  p90: number | null;
}

export interface TicketAnalytics {
  granularity: Granularity;
  from: string;
  to: string;
  buckets: AnalyticsBucket[];
  opened: number[];
  solved: number[];
  backlog: number[];
  businessDays: number[];
  /** Aberturas por dia útil em cada balde. */
  rate: number[];
  /** Mediana das taxas dos 8 baldes anteriores, quando há histórico. */
  reference: (number | null)[];
  p50: (number | null)[];
  p90: (number | null)[];
  /** Matriz segunda a domingo × 0h a 23h, no fuso do município. */
  heatmap: {
    rows: string[];
    columns: string[];
    matrix: number[][];
    max: number;
  };
  totals: {
    opened: number;
    solved: number;
    backlog: number;
    p50: number | null;
    p90: number | null;
    tickets: number;
    businessDays: number;
  };
  /** P4.1 — idade dos chamados abertos ao fim do recorte. */
  aging: {
    buckets: AgingBucket[];
    total: number;
    median: number | null;
    oldest: number | null;
  };
  /** P4.2 — SLA em quatro fatias, com a base que realmente tem SLA. */
  sla: {
    slices: SlaSlice[];
    withSla: number;
    compliance: number | null;
  };
  /** P4.3 — composição mensal por papel do DSI, prioridade e vínculo. */
  composition: {
    role: CompositionSeries[];
    priority: CompositionSeries[];
    link: CompositionSeries[];
  };
  /** P4.5 — aberturas por tipo, empilhadas por mês. */
  types: CompositionSeries[];
  /** P4.5 — aberturas por categoria (seis maiores + demais). */
  categories: CompositionSeries[];
  /** P4.4 — recorte atual contra o período anterior de mesmo nº de dias úteis. */
  comparison: {
    current: WindowMetrics;
    previous: WindowMetrics & { from: string; to: string };
    delta: {
      opened: number;
      solved: number;
      rate: number | null;
      p50: number | null;
      p90: number | null;
    };
  };
}

const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const WEEKDAYS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

const parseDate = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const formatDate = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * 86_400_000);

function startOfBucket(date: Date, granularity: Granularity) {
  if (granularity === "month")
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  if (granularity === "week")
    return addDays(date, -((date.getUTCDay() + 6) % 7));
  return date;
}

function endOfBucket(start: Date, granularity: Granularity) {
  if (granularity === "month")
    return new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    );
  if (granularity === "week") return addDays(start, 6);
  return start;
}

function labelOf(start: Date, granularity: Granularity) {
  const day = String(start.getUTCDate()).padStart(2, "0");
  const month = start.getUTCMonth();
  if (granularity === "month")
    return `${MONTHS[month]}/${String(start.getUTCFullYear()).slice(2)}`;
  return `${day}/${MONTHS[month]}`;
}

/** Segunda a sexta. Feriados não são descontados. */
export function businessDaysBetween(start: string, end: string) {
  let count = 0;
  for (
    let cursor = parseDate(start);
    cursor <= parseDate(end);
    cursor = addDays(cursor, 1)
  ) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

/** Quantil por interpolação linear sobre valores já ordenados. */
export function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  const next = sorted[base + 1];
  return next === undefined
    ? sorted[base]
    : sorted[base] + rest * (next - sorted[base]);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function hourOf(iso: string) {
  const hour = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(new Date(iso))
    .find((part) => part.type === "hour")?.value;
  return Number(hour ?? 0) % 24;
}

/**
 * Mesmo recorte da fila, agregado. A janela vale para as datas dos eventos
 * (abertura e solução); o backlog usa o histórico completo da captura.
 */
export interface AnalyticsFilters extends Partial<TicketFilters> {
  granularity?: Granularity;
}

export interface AnalyticsOptions {
  granularity: Granularity;
  /** Primeiro dia do recorte, AAAA-MM-DD. */
  from: string;
  /** Último dia do recorte, AAAA-MM-DD. */
  to: string;
}

/**
 * Agrega a captura em série temporal, taxa por dia útil, tempo de solução e
 * mapa de calor. Aberturas e encerramentos são contados pela data do evento
 * dentro do recorte; o backlog acumula todo o histórico da captura.
 */
export function buildTicketAnalytics(
  tickets: TicketRow[],
  { granularity, from, to }: AnalyticsOptions,
): TicketAnalytics {
  const buckets: AnalyticsBucket[] = [];
  const first = startOfBucket(parseDate(from), granularity);
  const last = parseDate(to);
  for (
    let cursor = first;
    cursor <= last;
    cursor = startOfBucket(
      addDays(endOfBucket(cursor, granularity), 1),
      granularity,
    )
  ) {
    const end = endOfBucket(cursor, granularity);
    buckets.push({
      key: formatDate(cursor),
      label: labelOf(cursor, granularity),
      start: formatDate(cursor),
      end: formatDate(end),
    });
  }
  const index = new Map(
    buckets.map((bucket, position) => [bucket.key, position]),
  );
  const positionOf = (date: string) =>
    index.get(formatDate(startOfBucket(parseDate(date), granularity)));

  const opened = new Array(buckets.length).fill(0) as number[];
  const solved = new Array(buckets.length).fill(0) as number[];
  const durations = buckets.map(() => [] as number[]);
  const openedDates: string[] = [];
  const solvedDates: string[] = [];
  const matrix = Array.from(
    { length: 7 },
    () => new Array(24).fill(0) as number[],
  );

  for (const ticket of tickets) {
    const openedDate = municipalDate(ticket.openedAt);
    openedDates.push(openedDate);
    const openedAt = positionOf(openedDate);
    const inWindow = openedDate >= from && openedDate <= to;
    if (openedAt !== undefined && inWindow) {
      opened[openedAt]++;
      const weekday = (parseDate(openedDate).getUTCDay() + 6) % 7;
      matrix[weekday][hourOf(ticket.openedAt)]++;
    }
    if (ticket.solvedAt) {
      const solvedDate = municipalDate(ticket.solvedAt);
      solvedDates.push(solvedDate);
      const solvedAt = positionOf(solvedDate);
      if (solvedAt !== undefined && solvedDate >= from && solvedDate <= to) {
        solved[solvedAt]++;
        durations[solvedAt].push(
          (Date.parse(ticket.solvedAt) - Date.parse(ticket.openedAt)) /
            86_400_000,
        );
      }
    }
  }

  // O backlog é medido no fim de cada balde, sem avançar além do recorte:
  // o balde corrente é parcial e não deve projetar datas futuras.
  const backlog = buckets.map((bucket) => {
    const end = bucket.end > to ? to : bucket.end;
    const openedUntil = openedDates.filter((date) => date <= end).length;
    const solvedUntil = solvedDates.filter((date) => date <= end).length;
    return openedUntil - solvedUntil;
  });
  const businessDays = buckets.map(
    (bucket) =>
      businessDaysBetween(
        bucket.start < from ? from : bucket.start,
        bucket.end > to ? to : bucket.end,
      ) || 1,
  );
  const rate = opened.map((count, position) => count / businessDays[position]);
  const reference = rate.map((_, position) => {
    const previous = rate.slice(Math.max(0, position - 8), position);
    return previous.length >= 3 ? median(previous) : null;
  });
  const p50 = durations.map((list) =>
    quantile(
      [...list].sort((a, b) => a - b),
      0.5,
    ),
  );
  const p90 = durations.map((list) =>
    quantile(
      [...list].sort((a, b) => a - b),
      0.9,
    ),
  );
  const allDurations = durations.flat().sort((a, b) => a - b);
  const max = Math.max(1, ...matrix.flat());

  // ---------- P4: recortes adicionais ----------
  const endOfWindow = parseDate(to);
  const openedInWindow = tickets.filter((ticket) => {
    const openedDate = municipalDate(ticket.openedAt);
    return openedDate >= from && openedDate <= to;
  });

  // P4.1 — aging: chamados ainda abertos no último dia do recorte.
  const openAtEnd = tickets.filter((ticket) => {
    const openedDate = municipalDate(ticket.openedAt);
    if (openedDate > to) return false;
    const solvedDate = ticket.solvedAt ? municipalDate(ticket.solvedAt) : null;
    return solvedDate === null || solvedDate > to;
  });
  const ages = openAtEnd
    .map(
      (ticket) =>
        (endOfWindow.getTime() -
          parseDate(municipalDate(ticket.openedAt)).getTime()) /
        86_400_000,
    )
    .sort((a, b) => a - b);
  const aging = {
    buckets: AGE_BANDS.map((band) => ({
      key: band.key,
      label: band.label,
      count: ages.filter((age) => age >= band.min && age <= band.max).length,
    })),
    total: ages.length,
    median: quantile(ages, 0.5),
    oldest: ages.length ? ages[ages.length - 1] : null,
  };

  // P4.2 — SLA em quatro fatias, sempre com a base explícita.
  const slaCounts = { on_time: 0, overdue: 0, pending: 0, not_configured: 0 };
  for (const ticket of openedInWindow) {
    if (ticket.slaState === "on_time") slaCounts.on_time += 1;
    else if (ticket.slaState === "overdue") slaCounts.overdue += 1;
    else if (ticket.slaState === "pending") slaCounts.pending += 1;
    else slaCounts.not_configured += 1;
  }
  const withSla = slaCounts.on_time + slaCounts.overdue;
  const sla = {
    slices: [
      { key: "on_time", label: "Cumprido", count: slaCounts.on_time },
      { key: "overdue", label: "Estourado", count: slaCounts.overdue },
      {
        key: "pending",
        label: "Pendente / suspenso",
        count: slaCounts.pending,
      },
      {
        key: "not_configured",
        label: "Sem SLA",
        count: slaCounts.not_configured,
      },
    ],
    withSla,
    compliance: withSla ? slaCounts.on_time / withSla : null,
  };

  // P4.3 e P4.5 — composição por mês sobre as aberturas do recorte.
  const compose = (
    keyOf: (ticket: TicketRow) => string | null,
    labels: Record<string, string>,
  ): CompositionSeries[] => {
    const series = new Map<string, number[]>(
      Object.keys(labels).map((key) => [
        key,
        new Array(buckets.length).fill(0) as number[],
      ]),
    );
    for (const ticket of openedInWindow) {
      const key = keyOf(ticket);
      if (!key) continue;
      const position = positionOf(municipalDate(ticket.openedAt));
      if (position === undefined) continue;
      const values = series.get(key);
      if (values) values[position] += 1;
    }
    return [...series.entries()].map(([key, values]) => ({
      key,
      label: labels[key],
      values,
    }));
  };

  const ROLE_LABELS: Record<string, string> = {
    assigned: "Atribuído ao DSI",
    observer: "Observador",
    none: "Sem papel do DSI",
  };
  const PRIORITY_LABELS: Record<string, string> = {
    low: "Muito baixa / baixa",
    medium: "Média",
    high: "Alta",
    critical: "Muito alta / crítica",
  };
  const LINK_LABELS: Record<string, string> = {
    manual: "Manual",
    glpi: "GLPI",
    supplier: "Fornecedor",
    ambiguous: "Ambíguo",
    unassigned: "Sem vínculo",
  };
  const TYPE_LABELS: Record<string, string> = {
    "1": "Requisição",
    "2": "Incidente",
    "0": "Sem tipo",
  };

  const composition = {
    role: compose(
      (ticket) =>
        ticket.groupRoles.includes("assigned")
          ? "assigned"
          : ticket.groupRoles.includes("observer")
            ? "observer"
            : "none",
      ROLE_LABELS,
    ),
    priority: compose((ticket) => {
      const priority = ticket.priority ?? 3;
      if (priority <= 2) return "low";
      if (priority === 3) return "medium";
      if (priority === 4) return "high";
      return "critical";
    }, PRIORITY_LABELS),
    link: compose((ticket) => ticket.matchReason, LINK_LABELS),
  };

  const types = compose(
    (ticket) => String(ticket.ticketType ?? 0),
    TYPE_LABELS,
  );

  const perCategory = new Map<string, number>();
  for (const ticket of openedInWindow) {
    const name = ticket.categoryTitle ?? "Sem categoria";
    perCategory.set(name, (perCategory.get(name) ?? 0) + 1);
  }
  const topCategories = [...perCategory.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
    .slice(0, 6)
    .map(([name]) => name);
  const categoryLabels: Record<string, string> = {};
  for (const name of topCategories) categoryLabels[name] = name;
  if (perCategory.size > topCategories.length)
    categoryLabels.__outras__ = "Demais categorias";
  const categories = compose((ticket) => {
    const name = ticket.categoryTitle ?? "Sem categoria";
    return topCategories.includes(name) ? name : "__outras__";
  }, categoryLabels);

  // P4.4 — comparação com o período anterior de mesmo nº de dias úteis.
  const currentMetrics = windowMetrics(tickets, from, to);
  const previousRange = previousWindow(from, to);
  const previousMetrics = {
    ...previousRange,
    ...windowMetrics(tickets, previousRange.from, previousRange.to),
  };
  const comparison = {
    current: currentMetrics,
    previous: previousMetrics,
    delta: {
      opened: currentMetrics.opened - previousMetrics.opened,
      solved: currentMetrics.solved - previousMetrics.solved,
      rate: currentMetrics.rate - previousMetrics.rate,
      p50:
        currentMetrics.p50 !== null && previousMetrics.p50 !== null
          ? currentMetrics.p50 - previousMetrics.p50
          : null,
      p90:
        currentMetrics.p90 !== null && previousMetrics.p90 !== null
          ? currentMetrics.p90 - previousMetrics.p90
          : null,
    },
  };

  return {
    granularity,
    from,
    to,
    buckets,
    opened,
    solved,
    backlog,
    businessDays,
    rate,
    reference,
    p50,
    p90,
    heatmap: {
      rows: WEEKDAYS,
      columns: Array.from({ length: 24 }, (_, hour) =>
        String(hour).padStart(2, "0"),
      ),
      matrix,
      max,
    },
    totals: {
      opened: opened.reduce((sum, value) => sum + value, 0),
      solved: solved.reduce((sum, value) => sum + value, 0),
      backlog: backlog.at(-1) ?? 0,
      p50: quantile(allDurations, 0.5),
      p90: quantile(allDurations, 0.9),
      tickets: tickets.length,
      businessDays: businessDays.reduce((sum, value) => sum + value, 0),
    },
    aging,
    sla,
    composition,
    types,
    categories,
    comparison,
  };
}

/** Faixas de idade do backlog, em dias corridos desde a abertura. */
const AGE_BANDS: { key: string; label: string; min: number; max: number }[] = [
  { key: "0-7", label: "Até 7 dias", min: 0, max: 7 },
  { key: "8-30", label: "8 a 30 dias", min: 8, max: 30 },
  { key: "31-90", label: "31 a 90 dias", min: 31, max: 90 },
  { key: "91-180", label: "91 a 180 dias", min: 91, max: 180 },
  {
    key: "180+",
    label: "Mais de 180 dias",
    min: 181,
    max: Number.POSITIVE_INFINITY,
  },
];

/** Métricas de um recorte, pela data do evento — base da comparação P4.4. */
export function windowMetrics(
  tickets: TicketRow[],
  from: string,
  to: string,
): WindowMetrics {
  let opened = 0;
  let solved = 0;
  const durations: number[] = [];
  for (const ticket of tickets) {
    const openedDate = municipalDate(ticket.openedAt);
    if (openedDate >= from && openedDate <= to) opened += 1;
    if (ticket.solvedAt) {
      const solvedDate = municipalDate(ticket.solvedAt);
      if (solvedDate >= from && solvedDate <= to) {
        solved += 1;
        durations.push(
          (Date.parse(ticket.solvedAt) - Date.parse(ticket.openedAt)) /
            86_400_000,
        );
      }
    }
  }
  durations.sort((a, b) => a - b);
  const businessDays = businessDaysBetween(from, to) || 1;
  return {
    opened,
    solved,
    businessDays,
    rate: opened / businessDays,
    p50: quantile(durations, 0.5),
    p90: quantile(durations, 0.9),
  };
}

/**
 * Recorte anterior com a mesma quantidade de dias úteis, terminando na véspera
 * de `from`. Comparar 30 dias corridos com 30 dias corridos engana quando um
 * período tem feriado e o outro não.
 */
export function previousWindow(from: string, to: string) {
  const target = Math.max(1, businessDaysBetween(from, to));
  const lastDay = addDays(parseDate(from), -1);
  let cursor = lastDay;
  let counted = 0;
  let start = lastDay;
  while (counted < target) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) counted += 1;
    start = cursor;
    if (counted >= target) break;
    cursor = addDays(cursor, -1);
  }
  return { from: formatDate(start), to: formatDate(lastDay) };
}

/** Recorte padrão: do primeiro dia do mês 11 meses atrás até hoje. */
export function defaultWindow(now = new Date()) {
  const to = municipalToday(now);
  const end = parseDate(to);
  const start = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1),
  );
  return { from: formatDate(start), to };
}
