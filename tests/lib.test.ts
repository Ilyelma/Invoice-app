import { describe, expect, it } from "vitest";
import { formatCents, formatRate, invoiceTotals, lineHtCents, parseCents, parseQuantityMilli, roundDiv } from "@/lib/money";
import { amountToWords, integerToWords } from "@/lib/words";
import { formatInvoiceNumber, freeSeqs, parseInvoiceSeq, suggestSeq } from "@/lib/numbering";

describe("calcul des totaux", () => {
  it("arrondit au demi supérieur", () => {
    expect(roundDiv(5n, 10n)).toBe(1n);
    expect(roundDiv(4n, 10n)).toBe(0n);
    expect(roundDiv(-5n, 10n)).toBe(-1n);
  });
  it("ligne : quantité décimale × prix", () => {
    expect(lineHtCents(1500, 10000)).toBe(15000n); // 1,5 × 100,00
    expect(lineHtCents(333, 100)).toBe(33n); // 0,333 × 1,00 = 0,333 → 0,33
    expect(lineHtCents(335, 100)).toBe(34n); // 0,335 → 0,34
  });
  it("0,1 + 0,2 ne pose pas de problème de virgule flottante", () => {
    const t = invoiceTotals([{ quantityMilli: 1000, unitPriceHtCents: 10 }, { quantityMilli: 1000, unitPriceHtCents: 20 }], 2000);
    expect(t).toEqual({ htCents: 30n, vatCents: 6n, ttcCents: 36n });
  });
  it("TVA calculée une fois sur le total HT", () => {
    // 3 lignes à 0,33 : TVA par ligne = 0,07 × 3 = 0,21 ; sur le total 0,99 × 20 % = 0,198 → 0,20
    const t = invoiceTotals(Array(3).fill({ quantityMilli: 1000, unitPriceHtCents: 33 }), 2000);
    expect(t).toEqual({ htCents: 99n, vatCents: 20n, ttcCents: 119n });
  });
  it("gros montants exacts", () => {
    const t = invoiceTotals([{ quantityMilli: 30000, unitPriceHtCents: 17_166_667 }], 2000);
    expect(t.htCents).toBe(515_000_010n);
    expect(t.ttcCents).toBe(618_000_012n);
  });
  it("formatage et saisie", () => {
    expect(formatCents(123456789n)).toBe("1\u202f234\u202f567,89");
    expect(formatCents(5)).toBe("0,05");
    expect(parseCents("1 234,5")).toBe(123450);
    expect(parseCents("12.345")).toBeNull();
    expect(parseCents("abc")).toBeNull();
    expect(parseQuantityMilli("1,5")).toBe(1500);
    expect(formatRate(2000)).toBe("20 %");
    expect(formatRate(550)).toBe("5,5 %");
  });
});

describe("montant en lettres", () => {
  const cases: [number, string][] = [
    [71, "soixante-et-onze"], [80, "quatre-vingts"], [81, "quatre-vingt-un"], [90, "quatre-vingt-dix"],
    [95, "quatre-vingt-quinze"], [99, "quatre-vingt-dix-neuf"], [21, "vingt-et-un"], [200, "deux cents"],
    [201, "deux cent un"], [1000, "mille"], [80_000, "quatre-vingt mille"], [200_000, "deux cent mille"],
    [1_000_000, "un million"], [2_380_000, "deux millions trois cent quatre-vingt mille"],
  ];
  it.each(cases)("%i → %s", (n, w) => expect(integerToWords(BigInt(n))).toBe(w));
  it("avec centimes", () => {
    expect(amountToWords(123450n)).toBe("Mille deux cent trente-quatre dirhams et cinquante centimes");
    expect(amountToWords(101n)).toBe("Un dirham et un centime");
    expect(amountToWords(100_000_000n)).toBe("Un million de dirhams");
    expect(amountToWords(9580n)).toBe("Quatre-vingt-quinze dirhams et quatre-vingts centimes");
  });
});

describe("numérotation", () => {
  const cfg = { numberPrefix: "", numberSeparator: "_", seqDigits: 5 };
  it("format ZK MAROC", () => {
    expect(formatInvoiceNumber(cfg, 2026, 1)).toBe("2026_00001");
    expect(formatInvoiceNumber({ ...cfg, numberPrefix: "FA-" }, 2026, 12)).toBe("FA-2026_00012");
  });
  it("lecture du compteur", () => {
    expect(parseInvoiceSeq(cfg, 2026, "2026_00042")).toBe(42);
    expect(parseInvoiceSeq(cfg, 2026, "2025_00042")).toBeNull();
    expect(parseInvoiceSeq(cfg, 2026, "2026_042")).toBeNull();
    expect(parseInvoiceSeq(cfg, 2026, "SPECIAL-1")).toBeNull();
  });
  it("numéros libres et suggestion", () => {
    expect(freeSeqs(1, 5, [1, 2, 4])).toEqual([3, 5]);
    expect(suggestSeq(1, 5, [1, 2, 4])).toBe(3);
    expect(suggestSeq(1, 3, [1, 2, 3])).toBe(4);
    expect(suggestSeq(120, 0, [])).toBe(120); // départ fixé à 120, rien encore émis
    expect(freeSeqs(120, 122, [120, 122])).toEqual([121]); // rien avant le départ
  });
});
