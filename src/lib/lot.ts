import { lineTtcCents } from "./money";

export type LotLine = { quantityMilli: number; unitPriceTtcCents: number };
const total = (ls: LotLine[]) => ls.reduce((s, l) => s + Number(lineTtcCents(l.quantityMilli, l.unitPriceTtcCents)), 0);

/**
 * Nouveaux prix TTC pour que le lot fasse `targetCents` : tous les prix suivent la même proportion,
 * puis l'écart d'arrondi va sur la ligne à la plus petite quantité entière (exact si une ligne a 1 unité).
 * Renvoie les prix dans l'ordre des lignes ; l'écart restant éventuel est < plus petite quantité, en centimes.
 */
export function adjustPrices(lines: LotLine[], targetCents: number): number[] {
  const current = total(lines);
  if (!current || targetCents <= 0) return lines.map((l) => l.unitPriceTtcCents);
  const prices = lines.map((l) => Math.round((l.unitPriceTtcCents * targetCents) / current));
  const rest = targetCents - total(lines.map((l, i) => ({ ...l, unitPriceTtcCents: prices[i] })));
  const whole = lines.map((l, i) => ({ i, units: l.quantityMilli / 1000 })).filter((x) => Number.isInteger(x.units) && x.units > 0)
    .sort((a, b) => a.units - b.units);
  const pick = whole.find((x) => rest % x.units === 0) ?? whole[0];
  if (pick) prices[pick.i] = Math.max(0, prices[pick.i] + Math.trunc(rest / pick.units));
  return prices;
}

export const lotTotal = total;
