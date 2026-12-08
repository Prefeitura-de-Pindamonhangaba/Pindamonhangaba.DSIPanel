import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TimeSeriesChart, scaleFor } from "../../src/shared/components/charts";

test("escala do eixo cobre o maior valor e termina no topo", () => {
  for (const max of [0.7, 1, 2.55, 4, 7, 12.1, 73, 292]) {
    const { axisMax, ticks } = scaleFor(max);
    expect(axisMax).toBeGreaterThanOrEqual(max);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)).toBeCloseTo(axisMax, 6);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
  }
});

test("escala usa passo redondo e cobre valores fracionários", () => {
  // Regressão: com máximo 2,55 o eixo parava em 2 e a linha saía do gráfico.
  const { axisMax, ticks } = scaleFor(2.55);
  expect(axisMax).toBe(3);
  expect(ticks).toEqual([0, 1, 2, 3]);

  expect(scaleFor(292).axisMax).toBe(300);
  expect(scaleFor(292).ticks).toEqual([0, 100, 200, 300]);
  expect(scaleFor(0.7).ticks.length).toBeGreaterThanOrEqual(3);
  expect(scaleFor(0)).toEqual({ axisMax: 1, ticks: [0, 0.5, 1] });
});

// Regressão: ao ganhar suporte a barras empilhadas, as barras agrupadas
// passaram a acumular a base da série anterior e a segunda coluna subia para
// fora do gráfico ("Aberturas e encerramentos", jan/26).
const barsOf = (markup: string) =>
  [...markup.matchAll(/<rect\b[^>]*>/g)].map((match) => {
    const attr = (name: string) =>
      Number(
        new RegExp(`${name}="(-?[0-9.]+)"`).exec(match[0])?.[1] ?? Number.NaN,
      );
    const y = attr("y");
    const height = attr("height");
    return { y, height, bottom: y + height };
  });

test("barras agrupadas partem todas da linha de base", () => {
  const markup = renderToStaticMarkup(
    TimeSeriesChart({
      title: "t",
      labels: ["jan/26"],
      variant: "bars",
      series: [
        { label: "Abertos", color: "#1f6f5c", values: [172] },
        { label: "Encerrados", color: "#7a9e7e", values: [158] },
      ],
    }),
  );
  const bars = barsOf(markup);
  expect(bars).toHaveLength(2);
  expect(bars[0].bottom).toBeCloseTo(bars[1].bottom, 6);
  expect(bars[0].height).toBeGreaterThan(bars[1].height);
  expect(Math.min(...bars.map((bar) => bar.y))).toBeGreaterThanOrEqual(0);
});

test("barras empilhadas acumulam uma sobre a outra", () => {
  const markup = renderToStaticMarkup(
    TimeSeriesChart({
      title: "t",
      labels: ["jan/26"],
      variant: "bars",
      stacked: true,
      series: [
        { label: "Abertos", color: "#1f6f5c", values: [172] },
        { label: "Encerrados", color: "#7a9e7e", values: [158] },
      ],
    }),
  );
  const bars = barsOf(markup);
  expect(bars).toHaveLength(2);
  // A base do topo encosta no topo da de baixo.
  expect(bars[1].bottom).toBeCloseTo(bars[0].y, 6);
  expect(bars[1].y).toBeGreaterThanOrEqual(0);
});
