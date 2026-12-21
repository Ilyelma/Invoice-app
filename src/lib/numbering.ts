// Numérotation : {préfixe}{année}{séparateur}{compteur}, ex. "2026_00001" ou "FA-2026_0001".

export type NumberingConfig = { numberPrefix: string; numberSeparator: string; seqDigits: number };

export function formatInvoiceNumber(cfg: NumberingConfig, year: number, seq: number): string {
  return `${cfg.numberPrefix}${year}${cfg.numberSeparator}${String(seq).padStart(cfg.seqDigits, "0")}`;
}

/** Compteur contenu dans un numéro s'il suit le format de l'année donnée, sinon null (numéro libre). */
export function parseInvoiceSeq(cfg: NumberingConfig, year: number, number: string): number | null {
  const head = `${cfg.numberPrefix}${year}${cfg.numberSeparator}`;
  if (!number.startsWith(head)) return null;
  const tail = number.slice(head.length);
  if (!/^\d+$/.test(tail) || tail.length < cfg.seqDigits) return null;
  const seq = Number(tail);
  // "2026_007" et "2026_00007" désigneraient le même compteur : seul le format canonique compte.
  return seq > 0 && formatInvoiceNumber(cfg, year, seq) === number ? seq : null;
}

/** Trous entre startValue et lastValue (inclus), triés. */
export function freeSeqs(startValue: number, lastValue: number, used: Iterable<number>): number[] {
  const taken = new Set(used);
  const free: number[] = [];
  for (let s = startValue; s <= lastValue; s++) if (!taken.has(s)) free.push(s);
  return free;
}

/** Plus petit trou, sinon compteur suivant. */
export function suggestSeq(startValue: number, lastValue: number, used: Iterable<number>): number {
  const taken = new Set(used);
  const gap = freeSeqs(startValue, lastValue, taken)[0];
  if (gap !== undefined) return gap;
  let s = Math.max(lastValue + 1, startValue);
  while (taken.has(s)) s++; // numéro au format saisi hors compteur (ex. date d'une autre année)
  return s;
}

/** Prochain code libre « préfixe + compteur » (ex. C00012) : 1 de plus que le plus grand code au même préfixe. */
export function nextCode(prefix: string, digits: number, codes: Iterable<string>): string {
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`);
  let max = 0;
  for (const c of codes) { const m = re.exec(c); if (m) max = Math.max(max, Number(m[1])); }
  return prefix + String(max + 1).padStart(digits, "0");
}
