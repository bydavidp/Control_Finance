import { categoryColor, colorRank } from "../domain/categories";
import { MONTHS, capitalize, compactMoney, esc, money, monthName, parseDate, shortAmount } from "../domain/format";
import { cumulative, type Totals } from "../domain/calc";

/** Ancho disponible del contenedor; 0 si su pantalla no está visible. */
export const widthOf = (sel: string): number =>
  Math.floor(document.querySelector(sel)?.getBoundingClientRect().width ?? 0);

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Marcas redondas (1, 2 o 5 × 10ⁿ) que cubren el máximo. */
export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = mag * ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10);
  const ticks = [0];
  while ((ticks[ticks.length - 1] ?? 0) < max) ticks.push(ticks.length * step);
  return ticks;
}

interface Frame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function grid(f: Frame, ticks: number[], y: (v: number) => number): string {
  return ticks.map((t) => `
    <line class="${t === 0 ? "axis" : "grid"}" x1="${f.left}" x2="${f.width - f.right}" y1="${r1(y(t))}" y2="${r1(y(t))}"/>
    <text class="tick" x="${f.left - 8}" y="${r1(y(t)) + 4}" text-anchor="end">${t === 0 ? "0" : shortAmount(t)}</text>`).join("");
}

const svg = (f: Frame, label: string, body: string): string =>
  `<svg class="chart-svg" viewBox="0 0 ${f.width} ${f.height}" height="${f.height}" role="group" aria-label="${esc(label)}">${body}</svg>`;

/** Barra con las esquinas del extremo redondeadas y la base recta. */
function column(x: number, y: number, w: number, base: number, cls: string): string {
  const h = base - y;
  if (h <= 0) return "";
  const r = Math.min(4, h, w / 2);
  return `<path class="${cls}" d="M${r1(x)} ${base}V${r1(y + r)}q0 ${-r} ${r} ${-r}h${r1(w - 2 * r)}q${r} 0 ${r} ${r}V${base}z"/>`;
}

/** Ingresos y gastos por mes. Cada mes es un botón que lo selecciona. */
export function monthlyBars(data: Array<{ month: string } & Totals>, selected: string, width: number): string {
  const f: Frame = { width, height: 230, left: 44, right: 4, top: 12, bottom: 28 };
  const ticks = niceTicks(Math.max(...data.flatMap((d) => [d.income, d.expense])));
  const top = ticks[ticks.length - 1] ?? 1;
  const base = f.height - f.bottom;
  const y = (v: number): number => base - (v / top) * (base - f.top);
  const band = (width - f.left - f.right) / data.length;
  const bar = Math.min(22, band * 0.3);

  const body = data.map((d, i) => {
    const x = f.left + band * i;
    const mid = x + band / 2;
    const name = capitalize(monthName(d.month, true));
    const on = d.month === selected;
    return `
      <g class="month${on ? " is-on" : ""}" role="button" tabindex="0" aria-pressed="${on}" data-action="pick-month" data-month="${d.month}"
        aria-label="${esc(`${name}: ingresos ${money(d.income)}, gastos ${money(d.expense)}`)}"
        data-tip="${esc(`${name}|Ingresos  ${money(d.income)}|Gastos  ${money(d.expense)}|Balance  ${d.balance < 0 ? "−" : ""}${money(d.balance)}`)}">
        <rect class="hit" x="${r1(x + 2)}" y="2" width="${r1(band - 4)}" height="${f.height - 4}" rx="8"/>
        ${column(mid - bar - 1, y(d.income), bar, base, "fill-in")}
        ${column(mid + 1, y(d.expense), bar, base, "fill-out")}
        <text class="tick" x="${r1(mid)}" y="${f.height - 9}" text-anchor="middle">${(MONTHS[Number(d.month.slice(5)) - 1] ?? "").slice(0, 3)}</text>
      </g>`;
  }).join("");
  return svg(f, "Ingresos y gastos por mes", grid(f, ticks, y) + body);
}

/** Gasto acumulado del mes frente al anterior. `upTo`: último día con datos. */
export function paceLines(opts: {
  current: number[];
  previous: number[];
  upTo: number;
  month: string;
  previousMonth: string;
  width: number;
}): string {
  const { month, previousMonth, upTo, width } = opts;
  const current = cumulative(opts.current).slice(0, upTo);
  const hasPrevious = opts.previous.some((v) => v > 0);
  const previous = hasPrevious ? cumulative(opts.previous) : [];
  const days = Math.max(opts.current.length, previous.length);
  const f: Frame = { width, height: 220, left: 44, right: 10, top: 14, bottom: 28 };
  const ticks = niceTicks(Math.max(...current, ...previous, 0));
  const top = ticks[ticks.length - 1] ?? 1;
  const base = f.height - f.bottom;
  const plot = width - f.left - f.right;
  const x = (day: number): number => r1(f.left + ((day - 1) / (days - 1)) * plot);
  const y = (v: number): number => r1(base - (v / top) * (base - f.top));
  const line = (values: number[]): string => values.map((v, i) => `${i ? "L" : "M"}${x(i + 1)} ${y(v)}`).join("");
  const last = current.length;
  const end = current[last - 1] ?? 0;

  const labels = [1, 8, 15, 22, days].map((d) =>
    `<text class="tick" x="${x(d)}" y="${f.height - 9}" text-anchor="${d === days ? "end" : "middle"}">${d}</text>`).join("");

  const step = plot / (days - 1);
  const columns = Array.from({ length: days }, (_, i) => {
    const now = current[i];
    const before = previous[i];
    const lines = [`Día ${i + 1}`];
    if (now !== undefined) lines.push(`${capitalize(monthName(month))}  ${money(now)}`);
    if (before !== undefined) lines.push(`${capitalize(monthName(previousMonth))}  ${money(before)}`);
    const cx = x(i + 1);
    const anchor = y(now ?? before ?? 0);
    return `
      <g class="day" data-tip="${esc(lines.join("|"))}">
        <rect class="hit" x="${r1(cx - step / 2)}" y="0" width="${r1(step)}" height="${base}"/>
        <line class="cross" x1="${cx}" x2="${cx}" y1="${f.top}" y2="${base}"/>
        ${before !== undefined ? `<circle class="dot-prev" cx="${cx}" cy="${y(before)}" r="4"/>` : ""}
        ${now !== undefined ? `<circle class="dot-now" cx="${cx}" cy="${y(now)}" r="4"/>` : ""}
        <circle data-anchor cx="${cx}" cy="${anchor}" r="1"/>
      </g>`;
  }).join("");

  return svg(f, `Gasto acumulado de ${monthName(month)}: ${money(end)}`, `
    ${grid(f, ticks, y)}${labels}
    ${hasPrevious ? `<path class="line-prev" d="${line(previous)}"/>` : ""}
    ${last ? `<path class="area-now" d="${line(current)}L${x(last)} ${base}L${x(1)} ${base}z"/>
    <path class="line-now" d="${line(current)}"/>
    <circle class="end-now" cx="${x(last)}" cy="${y(end)}" r="5"/>` : ""}
    ${columns}`);
}

/** Dona de categorías. El color sigue a la categoría y el detalle está en la lista contigua. */
export function donut(items: Array<{ name: string; total: number }>, caption: string): string {
  const total = items.reduce((s, i) => s + i.total, 0);
  const R = 80;
  const W = 22;
  const C = 2 * Math.PI * R;
  const gap = items.length > 1 ? 2.5 : 0;
  let offset = 0;
  const arcs = [...items]
    .sort((a, b) => colorRank(categoryColor("expense", a.name)) - colorRank(categoryColor("expense", b.name)))
    .map((item) => {
      const length = (item.total / total) * C;
      const arc = `<circle cx="100" cy="100" r="${R}" stroke="${categoryColor("expense", item.name)}" stroke-width="${W}"
        stroke-dasharray="${r1(Math.max(0.8, length - gap))} ${r1(C)}" stroke-dashoffset="${r1(-offset)}"
        data-tip="${esc(`${item.name}|${money(item.total)}|${Math.round((item.total / total) * 100)} % del gasto`)}"/>`;
      offset += length;
      return arc;
    }).join("");
  return `<div class="donut">
    <svg class="chart-svg" viewBox="0 0 200 200" role="img" aria-label="Distribución del gasto por categoría"><g transform="rotate(-90 100 100)">${arcs}</g></svg>
    <div class="donut-center"><strong>${esc(compactMoney(total))}</strong><span>${esc(caption)}</span></div>
  </div>`;
}

/** Calendario del mes: más intenso cuanto mayor el gasto del día. */
export function calendarHeat(days: number[], month: string, today: string): string {
  const offset = (parseDate(`${month}-01`).getDay() + 6) % 7;
  const spent = days.filter((v) => v > 0).sort((a, b) => a - b);
  // Por cuartiles: un pago grande (el arriendo) no apaga el resto de los días.
  const level = (v: number): number => (v <= 0 ? 0 : 1 + Math.min(3, Math.floor((spent.indexOf(v) / spent.length) * 4)));
  const heads = ["L", "M", "X", "J", "V", "S", "D"].map((d) => `<span class="heat-head" aria-hidden="true">${d}</span>`).join("");
  const cells = days.map((v, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    const label = `${i + 1} de ${monthName(month)}`;
    const value = date > today && !v ? "Aún sin llegar" : v ? money(v) : "Sin gastos";
    return `<span class="heat-cell" data-level="${level(v)}"${date === today ? ' data-today=""' : ""}${date > today ? ' data-future=""' : ""}
      role="img" aria-label="${esc(`${label}: ${value}`)}" data-tip="${esc(`${label}|${value}`)}">${i + 1}</span>`;
  }).join("");
  return heads + "<span></span>".repeat(offset) + cells;
}
