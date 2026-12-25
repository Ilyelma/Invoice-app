// Calculs monétaires en entiers : centimes (montants), millièmes (quantités), points de base (TVA).
// Aucun float n'intervient dans un total.

/** Division entière arrondie au plus proche, demi vers l'extérieur (0,5 → 1). */
export function roundDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (2n * (r < 0n ? -r : r) >= d) return q + (n < 0n ? -1n : 1n);
  return q;
}

/** Le prix de référence est le TTC (saisi et enregistré) ; le HT et la TVA s'en déduisent. */

/** Total TTC d'une ligne = quantité × prix unitaire TTC, arrondi au centime. La quantité en millièmes peut avoir 3 décimales (6 au total). */
export function lineTtcCents(quantityMilli: number, unitPriceTtcCents: number): bigint {
  return roundDiv(BigInt(Math.round(quantityMilli * 1000)) * BigInt(unitPriceTtcCents), 1_000_000n);
}

/** HT contenu dans un montant TTC, arrondi au centime. */
export function htFromTtc(ttcCents: bigint | number, rateBp: number): bigint {
  return roundDiv(BigInt(ttcCents) * 10000n, BigInt(10000 + rateBp));
}

/** TTC d'un montant HT (conversion d'un prix HT importé, reprise des anciennes données). */
export function ttcFromHt(htCents: bigint | number, rateBp: number): bigint {
  const ht = BigInt(htCents);
  return ht + roundDiv(ht * BigInt(rateBp), 10000n);
}

export type Totals = { htCents: bigint; vatCents: bigint; ttcCents: bigint; lines: { totalTtcCents: bigint; totalHtCents: bigint }[] };

/**
 * Totaux d'une facture (un seul taux) : TTC = somme des lignes TTC, HT = TTC / (1 + taux), TVA = TTC − HT.
 * Le HT par ligne (imprimé sur le PDF) est réparti au plus fort reste pour que la somme des lignes = total HT.
 */
export function invoiceTotals(lines: { quantityMilli: number; unitPriceTtcCents: number }[], vatRateBp: number): Totals {
  const ttcs = lines.map((l) => lineTtcCents(l.quantityMilli, l.unitPriceTtcCents));
  const ttcCents = ttcs.reduce((s, x) => s + x, 0n);
  const htCents = htFromTtc(ttcCents, vatRateBp);
  const d = BigInt(10000 + vatRateBp);
  const exact = ttcs.map((t) => t * 10000n); // HT exact de chaque ligne = exact / d
  const ht = exact.map((e) => e / d);
  let rest = htCents - ht.reduce((s, x) => s + x, 0n);
  const order = exact.map((e, i) => ({ i, r: e % d })).sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i } of order) { if (rest <= 0n) break; ht[i] += 1n; rest -= 1n; }
  return { htCents, vatCents: ttcCents - htCents, ttcCents, lines: ttcs.map((t, i) => ({ totalTtcCents: t, totalHtCents: ht[i] })) };
}

/** 1234567 → "12 345,67" (espaces fines insécables comme séparateur de milliers). */
export function formatCents(cents: bigint | number): string {
  const v = BigInt(cents);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const int = (a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return (neg ? "-" : "") + int + "," + (a % 100n).toString().padStart(2, "0");
}

/** "1 234,5" ou "1234.50" → 123450 centimes. null si invalide (plus de 2 décimales, texte…). */
export function parseCents(input: string): number | null {
  return parseScaled(input, 2);
}

/** "1,5" → 1500 millièmes ; jusqu'à 6 décimales : "2464,2045" → 2464204.5. */
export function parseQuantityMilli(input: string): number | null {
  const v = parseScaled(input, 6);
  return v === null ? null : v / 1000;
}

/** Quantité affichée : 3 décimales au plus (arrondi) ; `decimals = 6` pour la saisie, sans perte. */
export function formatQuantity(milli: number, decimals: 3 | 6 = 3): string {
  const d = 10 ** decimals;
  const units = Math.round(milli * (d / 1000));
  const int = Math.trunc(units / d);
  const frac = Math.abs(units % d).toString().padStart(decimals, "0").replace(/0+$/, "");
  return int + (frac ? "," + frac : "");
}

/** 2000 → "20 %" ; 550 → "5,5 %" */
export function formatRate(bp: number): string {
  return formatQuantity(bp * 10) + " %";
}

function parseScaled(input: string, decimals: number): number | null {
  const s = String(input).trim().replace(/[\s\u202f\u00a0]/g, "").replace(",", ".");
  const m = new RegExp(`^(\\d+)(?:\\.(\\d{0,${decimals}}))?$`).exec(s);
  if (!m) return null;
  const v = Number(m[1]) * 10 ** decimals + Number((m[2] || "").padEnd(decimals, "0"));
  return Number.isSafeInteger(v) ? v : null;
}
