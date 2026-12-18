// Montant en toutes lettres, en français, à partir de centimes entiers.

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
  "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

/** 0–99. `plural` : « quatre-vingts » prend un s seulement en fin de nombre. */
function below100(n: number, plural: boolean): string {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10), u = n % 10;
  if (t < 7) return TENS[t] + (u === 1 ? "-et-un" : u ? "-" + UNITS[u] : "");
  if (t === 7) return "soixante" + (u === 1 ? "-et-onze" : "-" + UNITS[10 + u]);
  if (t === 8) return u ? "quatre-vingt-" + UNITS[u] : plural ? "quatre-vingts" : "quatre-vingt";
  return "quatre-vingt-" + UNITS[10 + u];
}

/** 1–999. `plural` faux devant « mille » (deux cent mille, quatre-vingt mille). */
function below1000(n: number, plural: boolean): string {
  const h = Math.floor(n / 100), r = n % 100;
  if (!h) return below100(r, plural);
  const head = h === 1 ? "cent" : UNITS[h] + " cent" + (r === 0 && plural ? "s" : "");
  return r ? head + " " + below100(r, plural) : head;
}

export function integerToWords(n: bigint): string {
  if (n === 0n) return "zéro";
  const parts: string[] = [];
  const billions = Number(n / 1_000_000_000n);
  const millions = Number((n / 1_000_000n) % 1000n);
  const thousands = Number((n / 1000n) % 1000n);
  const rest = Number(n % 1000n);
  if (billions) parts.push(below1000(billions, true) + (billions > 1 ? " milliards" : " milliard"));
  if (millions) parts.push(below1000(millions, true) + (millions > 1 ? " millions" : " million"));
  if (thousands) parts.push(thousands === 1 ? "mille" : below1000(thousands, false) + " mille");
  if (rest) parts.push(below1000(rest, true));
  return parts.join(" ");
}

export type CurrencyWords = { unit: string; units: string; sub: string; subs: string };
export const DIRHAM: CurrencyWords = { unit: "dirham", units: "dirhams", sub: "centime", subs: "centimes" };

/** 123450n → "Mille deux cent trente-quatre dirhams et cinquante centimes" */
export function amountToWords(cents: bigint, cur: CurrencyWords = DIRHAM): string {
  const int = cents / 100n, sub = Number(cents % 100n);
  // « un million de dirhams » : « de » après million(s)/milliard(s) sans reste
  const de = int > 0n && int % 1_000_000n === 0n ? " de" : "";
  let s = integerToWords(int) + de + " " + (int > 1n ? cur.units : cur.unit);
  if (sub) s += " et " + integerToWords(BigInt(sub)) + " " + (sub > 1 ? cur.subs : cur.sub);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
