// PDF de la déclaration pour le comptable (paysage).
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import "./invoice"; // enregistre la police « Sans »
import { formatCents, formatRate } from "@/lib/money";
import type { getDeclaration } from "@/server/declaration";
import type { DeclCol } from "@/server/exports";

type Decl = Awaited<ReturnType<typeof getDeclaration>>;
const money = (c: bigint) => formatCents(c).replace(/\u202f/g, " ");
const d = (x: Date) => x.toLocaleDateString("fr-FR", { timeZone: "UTC" });
const s = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 8, padding: 24 },
  row: { flexDirection: "row", borderBottom: "0.5 solid #ddd" },
  th: { padding: 3, fontWeight: "bold", backgroundColor: "#eee" },
  td: { padding: 3 },
});

export async function renderDeclarationPdf(decl: Decl, companyName: string, currency: string, cols: DeclCol[],
  totals: { label: string; t: Decl["totals"] }[], recap: boolean) {
  const text = (v: string | bigint | Date | null) => (v === null ? "" : typeof v === "bigint" ? money(v) : v instanceof Date ? d(v) : v);
  const cell = (i: number, v: string, bold = false) => (
    <Text key={i} style={[s.td, { width: cols[i].w, textAlign: cols[i].money ? "right" : "left" }, bold ? { fontWeight: "bold" } : {}]}>{v}</Text>
  );
  return renderToBuffer(
    <Document title={`Déclaration ${companyName} ${decl.from} au ${decl.to}`}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={{ fontSize: 13, fontWeight: "bold" }}>Déclaration TVA — {companyName}</Text>
        <Text style={{ marginBottom: 10 }}>Période du {d(new Date(decl.from))} au {d(new Date(decl.to))} · {decl.rows.length} facture(s) · montants en {currency}</Text>
        <View style={s.row} fixed>{cols.map((c, i) => <Text key={i} style={[s.th, { width: c.w, textAlign: c.money ? "right" : "left" }]}>{c.h}</Text>)}</View>
        {decl.rows.map((r) => (
          <View key={r.id} style={s.row} wrap={false}>{cols.map((c, i) => cell(i, text(c.value(r))))}</View>
        ))}
        {totals.map(({ label, t }, k) => (
          <View key={label} style={[s.row, k === 0 ? { borderTop: "1 solid #000" } : {}, cols[0]?.total ? { flexWrap: "wrap" } : {}]} wrap={false}>
            {cols[0]?.total && <Text style={[s.td, { width: "100%", fontWeight: "bold" }]}>{label}</Text>}
            {cols.map((c, i) => cell(i, c.total ? money(c.total(t)) : i === 0 ? label : "", true))}
          </View>
        ))}
        {recap && (
          <View style={{ marginTop: 14, width: 320 }} wrap={false}>
            <Text style={{ fontWeight: "bold", marginBottom: 4 }}>Récapitulatif TVA</Text>
            {decl.totals.byRate.map((r) => (
              <Text key={r.vatRateBp}>TVA {formatRate(r.vatRateBp)} : base HT {money(r.htCents)} · TVA {money(r.vatCents)} · TTC {money(r.ttcCents)} ({r.count} fact.)</Text>
            ))}
          </View>
        )}
      </Page>
    </Document>,
  );
}
