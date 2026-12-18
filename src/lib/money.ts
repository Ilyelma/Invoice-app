// Calculs monétaires en entiers : centimes (montants), millièmes (quantités), points de base (TVA).
// Aucun float n'intervient dans un total.

/** Division entière arrondie au plus proche, demi vers l'extérieur (0,5 → 1). */
export function roundDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (2n * (r < 0n ? -r : r) >= d) return q + (n < 0n ? -1n : 1n);
  return q;
}

/** Total HT d'une ligne en centimes = quantité × prix unitaire, arrondi au centime. */
export function lineHtCents(quantityMilli: number, unitPriceHtCents: number): bigint {
  return roundDiv(BigInt(quantityMilli) * BigInt(unitPriceHtCents), 1000n);
}

export type Totals = { htCents: bigint; vatCents: bigint; ttcCents: bigint };

/** Totaux d'une facture : la TVA est calculée une seule fois sur le total HT (un seul taux par facture). */
export function invoiceTotals(lines: { quantityMilli: number; unitPriceHtCents: number }[], vatRateBp: number): Totals {
  const htCents = lines.reduce((s, l) => s + lineHtCents(l.quantityMilli, l.unitPriceHtCents), 0n);
  const vatCents = roundDiv(htCents * BigInt(vatRateBp), 10000n);
  return { htCents, vatCents, ttcCents: htCents + vatCents };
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

/** "1,5" → 1500 millièmes. */
export function parseQuantityMilli(input: string): number | null {
  return parseScaled(input, 3);
}

export function formatQuantity(milli: number): string {
  const int = Math.trunc(milli / 1000);
  const frac = Math.abs(milli % 1000).toString().padStart(3, "0").replace(/0+$/, "");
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

/** Prix TTC d'un montant HT pour un taux donné (affichage ; la facture calcule la TVA sur le total HT). */
export const ttcCents = (htCents: number | bigint, rateBp: number) => {
  const ht = BigInt(htCents);
  return ht + roundDiv(ht * BigInt(rateBp), 10000n);
};
