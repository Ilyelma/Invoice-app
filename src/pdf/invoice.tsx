// PDF des factures, régénéré à la demande depuis les données figées de la facture.
// Chaque modèle est versionné (« zkmaroc-v1 ») : une version utilisée par des factures ne doit plus changer,
// sinon le PDF re-téléchargé ne serait plus identique à l'original. Pour faire évoluer un modèle, créer « -v2 ».
import path from "node:path";
import { readFileSync } from "node:fs";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { amountToWords, DIRHAM, type CurrencyWords } from "@/lib/words";
import { formatCents, formatQuantity, formatRate } from "@/lib/money";

const DIR = path.join(process.cwd(), "src/pdf");
Font.register({
  family: "Sans",
  fonts: [
    { src: path.join(DIR, "fonts/LiberationSans-Regular.ttf") },
    { src: path.join(DIR, "fonts/LiberationSans-Bold.ttf"), fontWeight: "bold" },
    { src: path.join(DIR, "fonts/LiberationSans-Italic.ttf"), fontStyle: "italic" },
  ],
});
Font.registerHyphenationCallback((w) => [w]); // pas de césure

type TaxId = { label: string; value: string };
export type PdfInvoice = {
  number: string; issueDate: Date; paymentMethod: string; notes: string;
  vatRateBp: number; totalHtCents: bigint; totalVatCents: bigint; totalTtcCents: bigint; currencyLabel: string; currencyCode: string;
  clientSnapshot: unknown; companySnapshot: unknown;
  lines: { reference: string; designation: string; unit: string; quantityMilli: number; unitPriceHtCents: number; vatRateBp: number; totalHtCents: bigint }[];
};
type CompanySnap = { name: string; legalName: string; address: string; city: string; email: string; phone: string; taxIds: TaxId[]; bankDetails: string; legalMentions: string; color: string; template: string };
type ClientSnap = { code: string; name: string; taxIds: TaxId[]; address: string; city: string; email: string; phone: string };

const money = (c: bigint | number) => formatCents(c).replace(/\u202f/g, " ");
const date = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "UTC" });
const taxId = (ids: TaxId[], label: string) => ids.find((t) => t.label.toUpperCase() === label)?.value ?? "";

function currencyWords(code: string, label: string): CurrencyWords {
  if (code === "MAD") return DIRHAM;
  if (code === "EUR") return { unit: "euro", units: "euros", sub: "centime", subs: "centimes" };
  return { unit: label, units: label, sub: "centième", subs: "centièmes" }; // shortcut: autres devises sans accord, à compléter si besoin
}

// ── Modèle ZK MAROC v1 (repris de l'ancienne application) ─────────────────

const zk = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 9, padding: "18 26 16 26", color: "#000", flexDirection: "column" },
  header: { alignItems: "center", marginBottom: 6, position: "relative" },
  date: { position: "absolute", right: 0, bottom: 3, borderBottom: "1.2 solid #000", paddingBottom: 1, paddingLeft: 4 },
  sep: { borderTop: "1.6 solid #555", marginBottom: 8 },
  info: { alignSelf: "center", width: "68%", borderTop: "1.6 solid #000", borderBottom: "1.6 solid #000", marginBottom: 10 },
  infoRow: { flexDirection: "row", paddingVertical: 2.5 },
  infoLabel: { width: "38%", textAlign: "center", fontWeight: "bold" },
  infoValue: { flex: 1, textAlign: "center" },
  table: { flexGrow: 1, border: "0.8 solid #bbb" },
  row: { flexDirection: "row" },
  th: { padding: "5 6", fontWeight: "bold", borderRight: "0.8 solid #bbb", borderBottom: "0.8 solid #bbb" },
  td: { padding: "4 6", borderRight: "0.8 solid #bbb" },
  bottom: { flexDirection: "row", justifyContent: "space-between", paddingTop: 5 },
  words: { flex: 1, paddingRight: 16, paddingTop: 3 },
  totals: { alignItems: "flex-end" },
  totalRow: { flexDirection: "row", paddingVertical: 3 },
  totalLabel: { width: 130, textAlign: "right", fontWeight: "bold", fontSize: 10, paddingRight: 12 },
  totalValue: { width: 90, textAlign: "right", fontSize: 10 },
  footer: { borderTop: "1.6 solid #aaa", marginTop: 8, paddingTop: 6, fontSize: 8, textAlign: "center", lineHeight: 1.6, color: "#222" },
});
const ZK_COLS = [
  { h: "Référence", w: "9%", a: "left" }, { h: "Description", w: "42%", a: "left" }, { h: "PU HT", w: "12%", a: "right" },
  { h: "Quantité", w: "9%", a: "right" }, { h: "Montant HT", w: "14%", a: "right" }, { h: "Taux TVA", w: "14%", a: "right" },
] as const;

function ZkMarocV1({ inv }: { inv: PdfInvoice }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const img = (f: string) => readFileSync(path.join(DIR, "zkmaroc-v1", f));
  const footer = [
    "Siege : " + [co.address, co.city].filter(Boolean).join(" "),
    ...co.taxIds.filter((t) => t.value).map((t) => `${t.label} : ${t.value}`),
    co.email,
  ].filter(Boolean).join(" – ");
  const cell = (i: number, last = ZK_COLS.length - 1) => ({ width: ZK_COLS[i].w, textAlign: ZK_COLS[i].a, ...(i === last ? { borderRight: 0 } : {}) });

  return (
    <Page size="A4" style={zk.page}>
      <View style={zk.header}>
        <Image src={img("logo-entete.jpg")} style={{ height: 86, objectFit: "contain" }} />
        <View style={zk.date}><Text><Text style={{ fontWeight: "bold" }}>Date : </Text>{date(inv.issueDate)}</Text></View>
      </View>
      <View style={zk.sep} />
      <View style={zk.info}>
        {[
          ["FACTURE N°", inv.number, true], ["CLIENT", cl.name || "—", true], ["ICE", taxId(cl.taxIds, "ICE"), false],
          ["ADRESSE", [cl.address, cl.city].filter(Boolean).join(", "), false], ["ID", cl.code, false], ["REGLEMENT", inv.paymentMethod, false],
        ].map(([label, value, bold]) => (
          <View key={String(label)} style={zk.infoRow}>
            <Text style={zk.infoLabel}>{label}</Text>
            <Text style={[zk.infoValue, bold ? { fontWeight: "bold" } : {}]}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={zk.table}>
        <View style={zk.row} fixed>
          {ZK_COLS.map((c, i) => <Text key={c.h} style={[zk.th, cell(i)]}>{c.h}</Text>)}
        </View>
        {inv.lines.map((l, k) => (
          <View key={k} style={zk.row} wrap={false}>
            <Text style={[zk.td, cell(0)]}>{l.reference}</Text>
            <Text style={[zk.td, cell(1)]}>{l.designation}</Text>
            <Text style={[zk.td, cell(2)]}>{money(l.unitPriceHtCents)}</Text>
            <Text style={[zk.td, cell(3)]}>{formatQuantity(l.quantityMilli)}</Text>
            <Text style={[zk.td, cell(4)]}>{money(l.totalHtCents)}</Text>
            <Text style={[zk.td, cell(5), { fontStyle: "italic" }]}>{formatRate(l.vatRateBp).replace(" %", ",00%")}</Text>
          </View>
        ))}
        {/* Ligne vide qui s'étire jusqu'aux totaux, comme l'ancien modèle */}
        <View style={[zk.row, { flexGrow: 1 }]}>
          {ZK_COLS.map((c, i) => <View key={c.h} style={[zk.td, cell(i)]} />)}
        </View>
      </View>
      <View style={zk.bottom} wrap={false}>
        <View style={zk.words}>
          <Text style={{ textDecoration: "underline", fontWeight: "bold", marginBottom: 4 }}>Arretee la presente facture a la somme de :</Text>
          <Text style={{ lineHeight: 1.5 }}>{amountToWords(inv.totalTtcCents, currencyWords(inv.currencyCode, inv.currencyLabel))}</Text>
        </View>
        <View style={zk.totals}>
          <View style={zk.totalRow}><Text style={zk.totalLabel}>TOTAL HT {inv.currencyLabel}</Text><Text style={[zk.totalValue, { fontWeight: "bold" }]}>{money(inv.totalHtCents)}</Text></View>
          <View style={zk.totalRow}><Text style={zk.totalLabel}>TVA {inv.currencyLabel}</Text><Text style={zk.totalValue}>{money(inv.totalVatCents)}</Text></View>
          <View style={zk.totalRow}><Text style={[zk.totalLabel, { fontSize: 11 }]}>TOTAL TTC {inv.currencyLabel}</Text><Text style={[zk.totalValue, { fontSize: 11, fontWeight: "bold" }]}>{money(inv.totalTtcCents)}</Text></View>
          <Image src={img("logo-pied.jpg")} style={{ height: 54, width: 54, objectFit: "contain", marginTop: 4 }} />
        </View>
      </View>
      <Text style={zk.footer} fixed>{footer}</Text>
    </Page>
  );
}

// ── Modèle classique v1 (logo, couleur, coordonnées bancaires, mentions) ──

const cl1 = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 9, padding: 32, color: "#111" },
  head: { flexDirection: "row", justifyContent: "space-between", marginBottom: 20 },
  box: { border: "0.8 solid #ccc", borderRadius: 3, padding: 8, width: "48%" },
  th: { padding: "5 4", fontWeight: "bold", color: "#fff" },
  td: { padding: "4 4", borderBottom: "0.5 solid #ddd" },
});

function ClassiqueV1({ inv, logo }: { inv: PdfInvoice; logo: Buffer | null }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const color = co.color || "#1f2937";
  const cols = [["Réf.", "10%"], ["Désignation", "40%"], ["Qté", "8%"], ["Unité", "8%"], ["PU HT", "12%"], ["TVA", "8%"], ["Total HT", "14%"]] as const;
  return (
    <Page size="A4" style={cl1.page}>
      <View style={cl1.head}>
        <View>
          {logo && <Image src={logo} style={{ maxHeight: 60, maxWidth: 180, marginBottom: 6, objectFit: "contain" }} />}
          <Text style={{ fontSize: 13, fontWeight: "bold" }}>{co.legalName}</Text>
          <Text>{[co.address, co.city].filter(Boolean).join(", ")}</Text>
          <Text>{[co.phone, co.email].filter(Boolean).join(" · ")}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontSize: 20, fontWeight: "bold", color }}>FACTURE</Text>
          <Text>N° {inv.number}</Text>
          <Text>Date : {date(inv.issueDate)}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: 16 }}>
        <View style={cl1.box}>
          <Text style={{ fontWeight: "bold" }}>{cl.name}</Text>
          <Text>{[cl.address, cl.city].filter(Boolean).join(", ")}</Text>
          {cl.taxIds.map((t) => <Text key={t.label}>{t.label} : {t.value}</Text>)}
          <Text>Code client : {cl.code}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", backgroundColor: color }} fixed>
        {cols.map(([h, w], i) => <Text key={h} style={[cl1.th, { width: w, textAlign: i >= 2 && i !== 3 ? "right" : "left" }]}>{h}</Text>)}
      </View>
      {inv.lines.map((l, k) => (
        <View key={k} style={{ flexDirection: "row" }} wrap={false}>
          {[l.reference, l.designation, formatQuantity(l.quantityMilli), l.unit, money(l.unitPriceHtCents), formatRate(l.vatRateBp), money(l.totalHtCents)].map((v, i) => (
            <Text key={i} style={[cl1.td, { width: cols[i][1], textAlign: i >= 2 && i !== 3 ? "right" : "left" }]}>{v}</Text>
          ))}
        </View>
      ))}
      <View style={{ flexDirection: "row", marginTop: 12 }} wrap={false}>
        <View style={{ flex: 1, paddingRight: 16 }}>
          <Text style={{ fontWeight: "bold" }}>Arrêtée la présente facture à la somme de :</Text>
          <Text>{amountToWords(inv.totalTtcCents, currencyWords(inv.currencyCode, inv.currencyLabel))}</Text>
          {inv.paymentMethod && <Text style={{ marginTop: 6 }}>Mode de paiement : {inv.paymentMethod}</Text>}
          {inv.notes && <Text style={{ marginTop: 6 }}>{inv.notes}</Text>}
        </View>
        <View style={{ width: 200 }}>
          {[["Total HT", inv.totalHtCents], [`TVA ${formatRate(inv.vatRateBp)}`, inv.totalVatCents]].map(([k, v]) => (
            <View key={String(k)} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 }}><Text>{String(k)}</Text><Text>{money(v as bigint)} {inv.currencyLabel}</Text></View>
          ))}
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderTop: `1.2 solid ${color}`, marginTop: 2 }}>
            <Text style={{ fontWeight: "bold", fontSize: 11 }}>Total TTC</Text><Text style={{ fontWeight: "bold", fontSize: 11 }}>{money(inv.totalTtcCents)} {inv.currencyLabel}</Text>
          </View>
        </View>
      </View>
      <View style={{ position: "absolute", bottom: 24, left: 32, right: 32, borderTop: "0.8 solid #ccc", paddingTop: 6, fontSize: 7.5, color: "#555", textAlign: "center" }} fixed>
        {co.bankDetails && <Text>{co.bankDetails}</Text>}
        <Text>{[co.legalName, ...co.taxIds.filter((t) => t.value).map((t) => `${t.label} ${t.value}`)].join(" – ")}</Text>
        {co.legalMentions && <Text>{co.legalMentions}</Text>}
      </View>
    </Page>
  );
}

/** Génère le PDF d'une facture. `logo` ne sert qu'au modèle classique. */
export async function renderInvoicePdf(inv: PdfInvoice, logo: Buffer | null = null): Promise<Buffer> {
  const template = (inv.companySnapshot as CompanySnap).template;
  const page = template === "zkmaroc-v1" ? <ZkMarocV1 inv={inv} /> : <ClassiqueV1 inv={inv} logo={logo} />;
  // Date de création fixée à la date de la facture : même facture → même fichier, octet pour octet.
  return renderToBuffer(<Document title={`Facture ${inv.number}`} author={(inv.companySnapshot as CompanySnap).legalName}
    creationDate={inv.issueDate} modificationDate={inv.issueDate} producer="Facturation" creator="Facturation">{page}</Document>);
}

export const pdfFileName = (number: string) => `Facture_${number.replace(/[^\w.-]+/g, "_")}.pdf`;
