import { describe, expect, it } from "vitest";
import { formatCents, formatRate, htFromTtc, invoiceTotals, lineTtcCents, parseCents, parseQuantityMilli, roundDiv, ttcFromHt } from "@/lib/money";
import { amountToWords, integerToWords } from "@/lib/words";
import { formatInvoiceNumber, freeSeqs, nextCode, parseInvoiceSeq, suggestSeq } from "@/lib/numbering";

describe("calcul des totaux (prix de référence TTC)", () => {
  it("arrondit au demi supérieur", () => {
    expect(roundDiv(5n, 10n)).toBe(1n);
    expect(roundDiv(4n, 10n)).toBe(0n);
    expect(roundDiv(-5n, 10n)).toBe(-1n);
  });
  it("ligne : quantité décimale × PU TTC", () => {
    expect(lineTtcCents(1500, 10000)).toBe(15000n); // 1,5 × 100,00
    expect(lineTtcCents(333, 100)).toBe(33n); // 0,333 → 0,33
    expect(lineTtcCents(335, 100)).toBe(34n); // 0,335 → 0,34
  });
  it("3 × 1 000,00 TTC à 20 % donne exactement 3 000,00 TTC (pas 2 999,99)", () => {
    const t = invoiceTotals([{ quantityMilli: 3000, unitPriceTtcCents: 100_000 }], 2000);
    expect([t.ttcCents, t.htCents, t.vatCents]).toEqual([300_000n, 250_000n, 50_000n]);
    expect(t.lines).toEqual([{ totalTtcCents: 300_000n, totalHtCents: 250_000n }]);
  });
  it("le HT des lignes est réparti pour que leur somme fasse le total HT", () => {
    const t = invoiceTotals(Array(3).fill({ quantityMilli: 1000, unitPriceTtcCents: 100_000 }), 2000);
    expect([t.ttcCents, t.htCents, t.vatCents]).toEqual([300_000n, 250_000n, 50_000n]);
    expect(t.lines.map((l) => l.totalHtCents)).toEqual([83_334n, 83_333n, 83_333n]);
    const u = invoiceTotals([{ quantityMilli: 1000, unitPriceTtcCents: 1 }, { quantityMilli: 1000, unitPriceTtcCents: 7 }, { quantityMilli: 2000, unitPriceTtcCents: 333 }], 1000);
    expect(u.lines.reduce((s, l) => s + l.totalHtCents, 0n)).toBe(u.htCents);
    expect(u.ttcCents).toBe(674n);
  });
  it("0,1 + 0,2 ne pose pas de problème de virgule flottante", () => {
    const t = invoiceTotals([{ quantityMilli: 1000, unitPriceTtcCents: 10 }, { quantityMilli: 1000, unitPriceTtcCents: 20 }], 2000);
    expect([t.ttcCents, t.htCents, t.vatCents]).toEqual([30n, 25n, 5n]);
  });
  it("conversions HT ↔ TTC", () => {
    expect(htFromTtc(618_000, 2000)).toBe(515_000n);
    expect(htFromTtc(100_000, 2000)).toBe(83_333n);
    expect(ttcFromHt(515_000, 2000)).toBe(618_000n);
    expect(ttcFromHt(83_333, 1000)).toBe(91_666n);
  });
  it("gros montants exacts", () => {
    const t = invoiceTotals([{ quantityMilli: 30000, unitPriceTtcCents: 20_600_000 }], 2000);
    expect([t.ttcCents, t.htCents, t.vatCents]).toEqual([618_000_000n, 515_000_000n, 103_000_000n]);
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
  it("prochain code client / produit avec préfixe", () => {
    expect(nextCode("C", 5, [])).toBe("C00001");
    expect(nextCode("C", 5, ["C00009", "C00002", "X00500", "C12A"])).toBe("C00010");
    expect(nextCode("CL-", 3, ["C00009", "CL-007"])).toBe("CL-008"); // ancien préfixe ignoré
    expect(nextCode("", 4, ["0012", "P0099"])).toBe("0013");
    expect(nextCode("P.", 2, ["P.05", "PX05"])).toBe("P.06"); // caractères spéciaux pris littéralement
  });

  it("numéros libres et suggestion", () => {
    expect(freeSeqs(1, 5, [1, 2, 4])).toEqual([3, 5]);
    expect(suggestSeq(1, 5, [1, 2, 4])).toBe(3);
    expect(suggestSeq(1, 3, [1, 2, 3])).toBe(4);
    expect(suggestSeq(120, 0, [])).toBe(120); // départ fixé à 120, rien encore émis
    expect(freeSeqs(120, 122, [120, 122])).toEqual([121]); // rien avant le départ
  });
});

describe("quantités à 6 décimales", () => {
  it("calcule avec 6 décimales et affiche 3 au plus", async () => {
    const { parseQuantityMilli, formatQuantity, lineTtcCents } = await import("@/lib/money");
    const q = parseQuantityMilli("2464,2045")!;
    expect(q).toBe(2464204.5);
    expect(lineTtcCents(q, 4400)).toBe(10842500n); // 108 425,00 comme dans Excel
    expect(formatQuantity(q)).toBe("2464,205");
    expect(formatQuantity(q, 6)).toBe("2464,2045");
    expect(parseQuantityMilli("1,1234567")).toBeNull();
    expect(lineTtcCents(3000, 100_000)).toBe(300_000n); // quantités entières inchangées
  });
});

describe("calcul de lot", () => {
  it("ajuste les prix pour tomber pile sur le montant visé", async () => {
    const { adjustPrices, lotTotal } = await import("@/lib/lot");
    const lines = [{ quantityMilli: 2000, unitPriceTtcCents: 960000 }, { quantityMilli: 3000, unitPriceTtcCents: 420000 }, { quantityMilli: 1000, unitPriceTtcCents: 300000 }];
    const prices = adjustPrices(lines, 27_200_000);
    expect(lotTotal(lines.map((l, i) => ({ ...l, unitPriceTtcCents: prices[i] })))).toBe(27_200_000);
    // Sans ligne à 1 unité : écart restant plus petit que la plus petite quantité
    const two = [{ quantityMilli: 220000, unitPriceTtcCents: 4500 }, { quantityMilli: 180000, unitPriceTtcCents: 6000 }];
    const p2 = adjustPrices(two, 5_150_000);
    expect(Math.abs(5_150_000 - lotTotal(two.map((l, i) => ({ ...l, unitPriceTtcCents: p2[i] }))))).toBeLessThan(180);
  });
});
