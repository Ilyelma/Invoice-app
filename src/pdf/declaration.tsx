// PDF de la déclaration pour le comptable (paysage).
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import "./invoice"; // enregistre la police « Sans »
import { formatCents, formatRate } from "@/lib/money";
import type { getDeclaration } from "@/server/declaration";

type Decl = Awaited<ReturnType<typeof getDeclaration>>;
const money = (c: bigint) => formatCents(c).replace(/\u202f/g, " ");
const d = (x: Date) => x.toLocaleDateString("fr-FR", { timeZone: "UTC" });
const s = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 8, padding: 24 },
  row: { flexDirection: "row", borderBottom: "0.5 solid #ddd" },
  th: { padding: 3, fontWeight: "bold", backgroundColor: "#eee" },
  td: { padding: 3 },
});

export async function renderDeclarationPdf(decl: Decl, companyName: string, currency: string, withCheck: boolean) {
  const rates = decl.totals.byRate.map((r) => r.vatRateBp);
  const cols: { h: string; w: number; right?: boolean }[] = [
    { h: "Numéro", w: 70 }, { h: "Date", w: 52 }, { h: "Client", w: 140 }, { h: "Total HT", w: 70, right: true },
    ...rates.map((r) => ({ h: `TVA ${formatRate(r)}`, w: 60, right: true })),
    { h: "Total TTC", w: 70, right: true },
    ...(withCheck ? [{ h: "Pointé", w: 50 }, { h: "Note", w: 120 }] : []),
  ];
  const cell = (i: number, v: string, bold = false) => (
    <Text key={i} style={[s.td, { width: cols[i].w, textAlign: cols[i].right ? "right" : "left" }, bold ? { fontWeight: "bold" } : {}]}>{v}</Text>
  );
  const vatCells = (rate: number, cents: bigint) => rates.map((r) => (r === rate ? money(cents) : ""));
  return renderToBuffer(
    <Document title={`Déclaration ${companyName} ${decl.from} au ${decl.to}`}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={{ fontSize: 13, fontWeight: "bold" }}>Déclaration TVA — {companyName}</Text>
        <Text style={{ marginBottom: 10 }}>Période du {d(new Date(decl.from))} au {d(new Date(decl.to))} · {decl.totals.count} facture(s) · montants en {currency}</Text>
        <View style={s.row} fixed>{cols.map((c, i) => <Text key={c.h} style={[s.th, { width: c.w, textAlign: c.right ? "right" : "left" }]}>{c.h}</Text>)}</View>
        {decl.rows.map((r) => (
          <View key={r.id} style={s.row} wrap={false}>
            {[r.number, d(r.issueDate), r.clientName, money(r.htCents), ...vatCells(r.vatRateBp, r.vatCents), money(r.ttcCents),
              ...(withCheck ? [r.checked ? "Oui" + (r.modifiedAfterCheck ? " (modifiée)" : "") : "Non", r.note] : [])].map((v, i) => cell(i, v))}
          </View>
        ))}
        {decl.rows.length !== decl.totals.count && (
          <View style={[s.row, { borderTop: "1 solid #000" }]} wrap={false}>
            {[decl.since ? "Total session" : "Total exporté", "", `${decl.shownTotals.count} fact.`, money(decl.shownTotals.htCents),
              ...rates.map((x) => money(decl.shownTotals.byRate.find((r) => r.vatRateBp === x)?.vatCents ?? 0n)), money(decl.shownTotals.ttcCents),
              ...(withCheck ? ["", ""] : [])].map((v, i) => cell(i, v, true))}
          </View>
        )}
        <View style={[s.row, { borderTop: "1 solid #000" }]} wrap={false}>
          {["Total période", "", "", money(decl.totals.htCents), ...decl.totals.byRate.map((r) => money(r.vatCents)), money(decl.totals.ttcCents),
            ...(withCheck ? [`Reste : ${decl.remainingToCheck}`, ""] : [])].map((v, i) => cell(i, v, true))}
        </View>
        <View style={{ marginTop: 14, width: 320 }} wrap={false}>
          <Text style={{ fontWeight: "bold", marginBottom: 4 }}>Récapitulatif TVA</Text>
          {decl.totals.byRate.map((r) => (
            <Text key={r.vatRateBp}>TVA {formatRate(r.vatRateBp)} : base HT {money(r.htCents)} · TVA {money(r.vatCents)} · TTC {money(r.ttcCents)} ({r.count} fact.)</Text>
          ))}
        </View>
      </Page>
    </Document>,
  );
}
