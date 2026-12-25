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

// Même mise en page pour YAGORED (yagored-v1) : seuls les logos et le pied de page sur deux lignes changent.
function ZkMarocV1({ inv, dir = "zkmaroc-v1", ext = "jpg", twoLineFooter = false }: { inv: PdfInvoice; dir?: string; ext?: string; twoLineFooter?: boolean }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const img = (f: string) => readFileSync(path.join(DIR, dir, `${f}.${ext}`));
  const ids = co.taxIds.filter((t) => t.value).map((t) => `${t.label} : ${t.value}`);
  const footer = twoLineFooter ? `Siège : ${[co.address, co.city].filter(Boolean).join(" ")}\n${ids.join(" – ")}` : [
    "Siege : " + [co.address, co.city].filter(Boolean).join(" "),
    ...co.taxIds.filter((t) => t.value).map((t) => `${t.label} : ${t.value}`),
    co.email,
  ].filter(Boolean).join(" – ");
  const cell = (i: number, last = ZK_COLS.length - 1) => ({ width: ZK_COLS[i].w, textAlign: ZK_COLS[i].a, ...(i === last ? { borderRight: 0 } : {}) });

  return (
    <Page size="A4" style={zk.page}>
      <View style={zk.header}>
        <Image src={img("logo-entete")} style={{ height: 86, objectFit: "contain" }} />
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
          <Image src={img("logo-pied")} style={{ height: 54, width: 54, objectFit: "contain", marginTop: 4 }} />
        </View>
      </View>
      <Text style={zk.footer} fixed>{footer}</Text>
    </Page>
  );
}

// ── Modèle NEXTPLUS v1 (d'après le modèle Excel de l'entreprise) ──────────

const NP_GREY = "#bfbfbf";
const np = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 8.5, padding: "22 30 18 30", color: "#000", flexDirection: "column" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 },
  box: { border: "0.8 solid #000", backgroundColor: NP_GREY },
  row: { flexDirection: "row" },
  cell: { paddingVertical: 2.5, paddingHorizontal: 4, fontWeight: "bold", textAlign: "center" },
  line: { borderTop: "0.8 solid #000" },
  sideR: { borderRight: "0.8 solid #000" },
  table: { flexGrow: 1, border: "0.8 solid #000", marginTop: 14 },
  th: { paddingVertical: 2.5, paddingHorizontal: 4, fontWeight: "bold", backgroundColor: NP_GREY, borderBottom: "0.8 solid #000" },
  td: { paddingVertical: 3, paddingHorizontal: 4 },
  footer: { alignItems: "center", marginTop: 12 },
  footText: { fontSize: 7, color: "#1aa59a", textAlign: "center", lineHeight: 1.5, marginTop: 4 },
});
const NP_COLS = [
  { h: "Réf", w: "8%", a: "center" }, { h: "Description", w: "51%", a: "left" }, { h: "PU HT", w: "12%", a: "right" },
  { h: "Quantité", w: "10%", a: "right" }, { h: "Montant HT", w: "19%", a: "right" },
] as const;
const NP_LABEL_W = "59%"; // libellés client / totaux : jusqu'à la colonne PU HT, comme le modèle

function NextplusV1({ inv }: { inv: PdfInvoice }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const logo = readFileSync(path.join(DIR, "nextplus-v1", "logo.png"));
  const cur = inv.currencyCode === "MAD" ? "Dirham" : inv.currencyLabel;
  // « 2026_00181 » s'affiche « FACTURE 2026 N° 00181 » ; un numéro libre reste entier.
  const m = /^(\d{4})\D*(\d+)$/.exec(inv.number);
  const footer = [
    "Siège social : " + [co.address, co.city].filter(Boolean).join(" "),
    ...co.taxIds.filter((t) => t.value).map((t) => `${t.label} : ${t.value}`),
  ].join(" – ");
  const col = (i: number) => ({ width: NP_COLS[i].w, textAlign: NP_COLS[i].a, ...(i < NP_COLS.length - 1 ? { borderRight: "0.8 solid #000" } : {}) });
  const pair = (rows: [string, string][], labelW: string, valueAlign: "center" | "right") => (
    <View style={np.box}>
      {rows.map(([k, v], i) => (
        <View key={k} style={[np.row, i ? np.line : {}]}>
          <Text style={[np.cell, np.sideR, { width: labelW }]}>{k}</Text>
          <Text style={[np.cell, { flex: 1, textAlign: valueAlign }]}>{v}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <Page size="A4" style={np.page}>
      <View style={np.head}>
        <Image src={logo} style={{ width: 200, objectFit: "contain" }} />
        <View style={{ width: 210 }}>
          {pair([
            [`${(co.city || "").toUpperCase()} LE`, date(inv.issueDate)],
            [m ? `FACTURE ${m[1]} N°` : "FACTURE N°", m ? m[2] : inv.number],
          ], "56%", "center")}
        </View>
      </View>
      {pair([["CLIENT", cl.name || "—"], ["ICE", taxId(cl.taxIds, "ICE")], ["ADRESSE", [cl.address, cl.city].filter(Boolean).join(", ")]], NP_LABEL_W, "center")}
      <View style={np.table}>
        <View style={np.row} fixed>
          {NP_COLS.map((c, i) => <Text key={c.h} style={[np.th, col(i), { textAlign: i === 1 ? "left" : "center" }]}>{c.h}</Text>)}
        </View>
        {inv.lines.map((l, k) => (
          <View key={k} style={np.row} wrap={false}>
            <Text style={[np.td, col(0)]}>{l.reference}</Text>
            <Text style={[np.td, col(1)]}>{l.designation}</Text>
            <Text style={[np.td, col(2)]}>{money(l.unitPriceHtCents)}</Text>
            <Text style={[np.td, col(3)]}>{formatQuantity(l.quantityMilli)}</Text>
            <Text style={[np.td, col(4)]}>{money(l.totalHtCents)}</Text>
          </View>
        ))}
        {/* Colonnes vides qui s'étirent jusqu'aux totaux */}
        <View style={[np.row, { flexGrow: 1 }]}>
          {NP_COLS.map((c, i) => <View key={c.h} style={[np.td, col(i)]} />)}
        </View>
      </View>
      <View wrap={false}>
        <View style={{ marginTop: 8 }}>
          {pair([
            [`Total hors taxe ${cur}`, money(inv.totalHtCents)],
            [`La taxe sur la valeur ajoutée (TVA) ${cur}`, money(inv.totalVatCents)],
            [`Toutes taxes comprises ${cur}`, money(inv.totalTtcCents)],
          ], NP_LABEL_W, "right")}
        </View>
        <View style={{ marginTop: 12, paddingLeft: 40 }}>
          <Text style={{ fontWeight: "bold", fontSize: 10, textDecoration: "underline", marginLeft: 20, marginBottom: 3 }}>Arrêtée la présente facture à la somme de :</Text>
          <Text style={{ fontWeight: "bold", fontSize: 10 }}>{amountToWords(inv.totalTtcCents, currencyWords(inv.currencyCode, inv.currencyLabel))}</Text>
        </View>
      </View>
      <View style={np.footer} fixed>
        <Image src={logo} style={{ width: 90, objectFit: "contain" }} />
        <Text style={np.footText}>{footer}</Text>
      </View>
    </Page>
  );
}

// ── Modèle BOXTARD v1 (d'après le modèle Excel de l'entreprise) ───────────

const BX_BLUE = "#3a8fd6";
const bx = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 8.5, padding: "16 22 14 22", color: "#000", flexDirection: "column" },
  frame: { flexGrow: 1, border: "1 solid #000", padding: 2, marginTop: 8 },
  inner: { flexGrow: 1, border: "0.6 solid #000", padding: "10 10 8 10", flexDirection: "column" },
  row: { flexDirection: "row" },
  b: { fontWeight: "bold" },
  table: { flexGrow: 1, border: "0.8 solid #000", marginTop: 14 },
  th: { paddingVertical: 2.5, paddingHorizontal: 3, fontWeight: "bold", backgroundColor: "#bfbfbf", borderBottom: "0.8 solid #000" },
  td: { paddingVertical: 3, paddingHorizontal: 3 },
  box: { border: "0.8 solid #000" },
  dot: { borderBottom: "0.5 dotted #000" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, borderTop: "1 solid #555", paddingTop: 6 },
});
const BX_COLS = [
  { h: "Référence", w: "10%", a: "left" }, { h: "Description", w: "45%", a: "left" }, { h: "PU HT", w: "11%", a: "right" },
  { h: "Quantité", w: "10%", a: "right" }, { h: "Montant HT", w: "12%", a: "right" }, { h: "Taux TVA", w: "12%", a: "center" },
] as const;

function BoxtardV1({ inv }: { inv: PdfInvoice }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const img = (f: string) => readFileSync(path.join(DIR, "boxtard-v1", f));
  const icon = img("icone.png");
  const col = (i: number) => ({ width: BX_COLS[i].w, textAlign: BX_COLS[i].a, ...(i < BX_COLS.length - 1 ? { borderRight: "0.8 solid #000" } : {}) });
  const rate = (bp: number) => formatRate(bp).replace(" %", "%");
  const vatRows = [800, 1000, 2000].map((bp) => [`TVA à ${bp / 100}% :`, bp === inv.vatRateBp ? money(inv.totalVatCents) : "-"]);
  return (
    <Page size="A4" style={bx.page}>
      <View style={{ alignItems: "center" }}><Image src={img("logo.png")} style={{ height: 74, objectFit: "contain" }} /></View>
      <View style={bx.frame}>
        <View style={bx.inner}>
          <View style={[bx.row, { justifyContent: "flex-end", marginBottom: 12, marginRight: 40 }]}>
            <Text style={[bx.b, { fontSize: 9.5, marginRight: 24 }]}>Date :</Text><Text style={[bx.b, { fontSize: 9.5 }]}>{date(inv.issueDate)}</Text>
          </View>
          <View style={[bx.row, bx.box, { minHeight: 90 }]}>
            <View style={{ width: "55%", borderRight: "0.8 solid #000", alignItems: "center", justifyContent: "center" }}>
              <Text style={[bx.b, { marginBottom: 6 }]}>FACTURE N°</Text>
              <Text style={[bx.b, { fontSize: 10 }]}>{inv.number}</Text>
            </View>
            <View style={{ flex: 1, padding: "4 6", fontSize: 8 }}>
              <Text><Text style={bx.b}>A : </Text>{cl.name}</Text>
              <Text><Text style={bx.b}>ICE : </Text>{taxId(cl.taxIds, "ICE")}</Text>
              <Text><Text style={bx.b}>ADRESSE : </Text>{[cl.address, cl.city].filter(Boolean).join(", ")}</Text>
              <View style={{ flexGrow: 1 }} />
              <Text><Text style={bx.b}>Code client : </Text>{cl.code}</Text>
            </View>
          </View>
          <View style={bx.table}>
            <View style={bx.row} fixed>
              {BX_COLS.map((c, i) => <Text key={c.h} style={[bx.th, col(i)]}>{c.h}</Text>)}
            </View>
            {inv.lines.map((l, k) => (
              <View key={k} style={bx.row} wrap={false}>
                <Text style={[bx.td, col(0)]}>{l.reference}</Text>
                <Text style={[bx.td, col(1)]}>{l.designation}</Text>
                <Text style={[bx.td, col(2)]}>{money(l.unitPriceHtCents)}</Text>
                <Text style={[bx.td, col(3)]}>{formatQuantity(l.quantityMilli)}</Text>
                <Text style={[bx.td, col(4)]}>{money(l.totalHtCents)}</Text>
                <Text style={[bx.td, col(5)]}>{rate(l.vatRateBp)}</Text>
              </View>
            ))}
            <View style={[bx.row, { flexGrow: 1 }]}>
              {BX_COLS.map((c, i) => <View key={c.h} style={[bx.td, col(i)]} />)}
            </View>
          </View>
          <View wrap={false} style={{ marginTop: 8 }}>
            <View style={[bx.row, { justifyContent: "space-between" }]}>
              <View style={{ fontSize: 7.5 }}>
                <Text><Text style={bx.b}>Règlement : </Text>{inv.paymentMethod}</Text>
              </View>
              <View style={{ width: 150 }}>
                <View style={[bx.row, bx.box]}>
                  <Text style={[bx.td, { width: 60, color: "#c0504d", borderRight: "0.8 solid #000" }]}>{inv.currencyLabel} HT</Text>
                  <Text style={[bx.td, { flex: 1, textAlign: "right" }]}>{money(inv.totalHtCents)}</Text>
                </View>
              </View>
            </View>
            <View style={[bx.row, { justifyContent: "flex-end", marginTop: 8 }]}>
              <View style={[bx.box, { width: 60, alignItems: "center", justifyContent: "center", borderRight: 0 }]}>
                <Text style={[bx.b, { fontSize: 10 }]}>TOTAL {inv.currencyLabel}</Text>
              </View>
              <View style={[bx.box, { width: 104 }]}>
                <View style={[bx.row, bx.dot]}><Text style={[bx.td, { width: 40, textAlign: "center" }]}>HT</Text><Text style={[bx.td, { flex: 1, textAlign: "right" }]}>{money(inv.totalHtCents)}</Text></View>
                <View style={bx.row}><Text style={[bx.td, bx.b, { width: 40, textAlign: "center", fontSize: 10 }]}>TTC</Text><Text style={[bx.td, bx.b, { flex: 1, textAlign: "right", fontSize: 10 }]}>{money(inv.totalTtcCents)}</Text></View>
              </View>
            </View>
            <View style={[bx.row, { justifyContent: "space-between", marginTop: 6 }]}>
              <View style={{ flex: 1, paddingRight: 20 }}>
                <Text style={[bx.b, { fontSize: 9.5, textDecoration: "underline", marginLeft: 70, marginBottom: 4 }]}>Arrêtée la présente facture à la somme de :</Text>
                <Text style={[bx.b, { fontSize: 9.5 }]}>{amountToWords(inv.totalTtcCents, currencyWords(inv.currencyCode, inv.currencyLabel))}</Text>
              </View>
              <View style={[bx.box, { width: 120, fontSize: 7, fontStyle: "italic" }]}>
                {[...vatRows, ["Total TVA :", money(inv.totalVatCents)]].map(([k, v], i) => (
                  <View key={k} style={[bx.row, i < 3 ? bx.dot : {}]}>
                    <Text style={[{ width: 60, padding: "1.5 3", borderRight: "0.5 dotted #000" }, i === 3 ? bx.b : {}]}>{k}</Text>
                    <Text style={{ flex: 1, padding: "1.5 3", textAlign: "right" }}>{v}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Text style={[bx.b, { fontStyle: "italic", fontSize: 9.5, marginTop: 6 }]}>Merci pour votre confiance</Text>
          </View>
        </View>
      </View>
      <View style={bx.footer} fixed>
        <Image src={icon} style={{ height: 30, objectFit: "contain" }} />
        <View style={{ flex: 1, alignItems: "center", fontSize: 7, color: BX_BLUE, lineHeight: 1.6 }}>
          <Text>Siège : {[co.address, co.city].filter(Boolean).join(" ")}</Text>
          <Text>{co.taxIds.filter((t) => t.value).map((t) => `${t.label} : ${t.value}`).join(" – ")}</Text>
        </View>
        <Image src={icon} style={{ height: 30, objectFit: "contain" }} />
      </View>
    </Page>
  );
}

// ── Modèle THE PIECES v1 (d'après le modèle Excel de l'entreprise) ────────

const tp = StyleSheet.create({
  page: { fontFamily: "Sans", fontSize: 8.5, padding: "20 26 16 26", color: "#000", flexDirection: "column" },
  row: { flexDirection: "row" },
  b: { fontWeight: "bold" },
  table: { flexGrow: 1, border: "1.4 solid #000", marginTop: 12 },
  th: { paddingVertical: 2.5, paddingHorizontal: 3, fontWeight: "bold", fontSize: 7.5, backgroundColor: "#bfbfbf", borderBottom: "1.4 solid #000" },
  td: { paddingVertical: 3, paddingHorizontal: 3 },
  tot: { flexDirection: "row", backgroundColor: "#bfbfbf", borderLeft: "1 solid #000", borderRight: "1 solid #000", borderBottom: "1 solid #000" },
});
const TP_COLS = [
  { h: "Référence", w: "10%", a: "left" }, { h: "Description", w: "45%", a: "left" }, { h: "PU HT", w: "11%", a: "right" },
  { h: "Quantité", w: "10%", a: "right" }, { h: "Montant HT", w: "12%", a: "right" }, { h: "Taux TVA", w: "12%", a: "center" },
] as const;

function ThePiecesV1({ inv }: { inv: PdfInvoice }) {
  const co = inv.companySnapshot as CompanySnap;
  const cl = inv.clientSnapshot as ClientSnap;
  const logo = readFileSync(path.join(DIR, "thepieces-v1", "logo.png"));
  const col = (i: number) => ({ width: TP_COLS[i].w, textAlign: TP_COLS[i].a, ...(i < TP_COLS.length - 1 ? { borderRight: "1 solid #000" } : {}) });
  // « 2026_F00011 » s'affiche « FACTURE 2026 N° F00011 » ; un numéro libre reste entier.
  const m = /^(\d{4})[_\-\s/]*(.+)$/.exec(inv.number);
  const ids = co.taxIds.filter((t) => t.value);
  const totals: [string, bigint][] = [[`TOTAL HT ${inv.currencyLabel}`, inv.totalHtCents], [`TVA ${inv.currencyLabel}`, inv.totalVatCents], [`TOTAL TTC ${inv.currencyLabel}`, inv.totalTtcCents]];
  return (
    <Page size="A4" style={tp.page}>
      <View style={[tp.row, { justifyContent: "space-between", alignItems: "flex-start" }]}>
        <Image src={logo} style={{ height: 105, objectFit: "contain", marginLeft: 12 }} />
        <View style={{ width: 215, minHeight: 92, border: "1 solid #1f3864", borderRadius: 14, padding: "10 8", justifyContent: "center", alignItems: "center" }}>
          <Text style={[tp.b, { textAlign: "center", marginBottom: 7 }]}>Siège social : {[co.address, co.city].filter(Boolean).join(" ")}</Text>
          <Text style={[tp.b, { textAlign: "center", marginBottom: 7 }]}>{ids.filter((t) => t.label.toUpperCase() !== "ICE").map((t) => `${t.label} : ${t.value}`).join(" / ")}</Text>
          <Text style={[tp.b, { textAlign: "center" }]}>{ids.filter((t) => t.label.toUpperCase() === "ICE").map((t) => `${t.label} : ${t.value}`).join(" / ")}</Text>
        </View>
      </View>
      <View style={[tp.row, { marginTop: 10, marginLeft: "52%" }]}>
        <Text style={[tp.b, { borderBottom: "1 solid #000", paddingHorizontal: 4 }]}>Date :    {date(inv.issueDate)}</Text>
      </View>
      <View style={[tp.row, { marginTop: 6 }]}>
        <View style={{ width: "50%", alignItems: "center", justifyContent: "center" }}>
          <Text style={[tp.b, { marginBottom: 6 }]}>{m ? `FACTURE ${m[1]} N°` : "FACTURE N°"}</Text>
          <Text style={tp.b}>{m ? m[2] : inv.number}</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text><Text style={tp.b}>Client : </Text>{cl.name}</Text>
          <Text><Text style={tp.b}>ICE : </Text>{taxId(cl.taxIds, "ICE")}</Text>
          <Text><Text style={tp.b}>ADRESSE : </Text>{[cl.address, cl.city].filter(Boolean).join(", ")}</Text>
          <Text><Text style={tp.b}>Code client : </Text>{cl.code}</Text>
        </View>
      </View>
      <View style={tp.table}>
        <View style={tp.row} fixed>
          {TP_COLS.map((c, i) => <Text key={c.h} style={[tp.th, col(i)]}>{c.h}</Text>)}
        </View>
        {inv.lines.map((l, k) => (
          <View key={k} style={tp.row} wrap={false}>
            <Text style={[tp.td, col(0)]}>{l.reference}</Text>
            <Text style={[tp.td, col(1)]}>{l.designation}</Text>
            <Text style={[tp.td, col(2)]}>{money(l.unitPriceHtCents)}</Text>
            <Text style={[tp.td, col(3)]}>{formatQuantity(l.quantityMilli)}</Text>
            <Text style={[tp.td, col(4)]}>{money(l.totalHtCents)}</Text>
            <Text style={[tp.td, col(5)]}>{formatRate(l.vatRateBp).replace(" %", "%")}</Text>
          </View>
        ))}
        <View style={[tp.row, { flexGrow: 1 }]}>
          {TP_COLS.map((c, i) => <View key={c.h} style={[tp.td, col(i)]} />)}
        </View>
      </View>
      <View wrap={false}>
        <View style={{ marginTop: 8, borderTop: "1 solid #000" }}>
          {totals.map(([k, v]) => (
            <View key={k} style={tp.tot}>
              <Text style={[tp.td, tp.b, { width: "55%", textAlign: "center", borderRight: "1 solid #000" }]}>{k}</Text>
              <Text style={[tp.td, tp.b, { flex: 1, textAlign: "right" }]}>{money(v)}</Text>
            </View>
          ))}
        </View>
        <View style={{ marginTop: 12, paddingLeft: 30 }}>
          <Text style={[tp.b, { fontSize: 9.5, textDecoration: "underline", marginLeft: 30, marginBottom: 3 }]}>Arrêtée la présente facture à la somme de :</Text>
          <Text style={[tp.b, { fontSize: 9.5 }]}>{amountToWords(inv.totalTtcCents, currencyWords(inv.currencyCode, inv.currencyLabel))}</Text>
        </View>
      </View>
      <View style={{ alignItems: "center", marginTop: 10 }} fixed>
        <Image src={logo} style={{ height: 42, objectFit: "contain" }} />
      </View>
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
  const cols = [["Réf.", "10%"], ["Désignation", "48%"], ["Qté", "8%"], ["PU HT", "12%"], ["TVA", "8%"], ["Total HT", "14%"]] as const;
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
        {cols.map(([h, w], i) => <Text key={h} style={[cl1.th, { width: w, textAlign: i >= 2 ? "right" : "left" }]}>{h}</Text>)}
      </View>
      {inv.lines.map((l, k) => (
        <View key={k} style={{ flexDirection: "row" }} wrap={false}>
          {[l.reference, l.designation, formatQuantity(l.quantityMilli), money(l.unitPriceHtCents), formatRate(l.vatRateBp), money(l.totalHtCents)].map((v, i) => (
            <Text key={i} style={[cl1.td, { width: cols[i][1], textAlign: i >= 2 ? "right" : "left" }]}>{v}</Text>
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
  const page = template === "zkmaroc-v1" ? <ZkMarocV1 inv={inv} />
    : template === "nextplus-v1" ? <NextplusV1 inv={inv} />
    : template === "boxtard-v1" ? <BoxtardV1 inv={inv} />
    : template === "thepieces-v1" ? <ThePiecesV1 inv={inv} />
    : template === "yagored-v1" ? <ZkMarocV1 inv={inv} dir="yagored-v1" ext="png" twoLineFooter />
    : <ClassiqueV1 inv={inv} logo={logo} />;
  // Date de création fixée à la date de la facture : même facture → même fichier, octet pour octet.
  return renderToBuffer(<Document title={`Facture ${inv.number}`} author={(inv.companySnapshot as CompanySnap).legalName}
    creationDate={inv.issueDate} modificationDate={inv.issueDate} producer="Facturation" creator="Facturation">{page}</Document>);
}

export const pdfFileName = (number: string) => `Facture_${number.replace(/[^\w.-]+/g, "_")}.pdf`;
