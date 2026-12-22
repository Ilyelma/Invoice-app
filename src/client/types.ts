// Formes des réponses de l'API (les montants BigInt arrivent en nombres).
export type Role = "ADMIN" | "EDITOR" | "READER";
export type Me = { id: string; login: string; name: string; role: Role };
export type TaxId = { label: string; value: string };

export type Company = {
  id: string; name: string; legalName: string; address: string; city: string; email: string; phone: string;
  taxIds: TaxId[]; bankDetails: string; legalMentions: string; color: string; template: string; logoMime: string | null;
  currencyCode: string; currencyLabel: string; numberPrefix: string; numberSeparator: string; seqDigits: number; archived: boolean;
};
export type Client = { id: string; code: string; name: string; kind: string; taxIds: TaxId[]; address: string; city: string; email: string; phone: string; notes: string; archived: boolean };
export type Category = { id: string; name: string; position: number; _count?: { products: number } };
export type Product = { id: string; reference: string; designation: string; unit: string; unitPriceTtcCents: number; vatRateBp: number; categoryId: string | null; category?: Category | null; archived: boolean };
export type TaxRate = { id: string; label: string; rateBp: number; isDefault: boolean; active: boolean };
export type Status = "NON_PAYEE" | "PAYEE";

export type InvoiceLine = { id?: string; position: number; productId: string | null; reference: string; designation: string; unit: string; quantityMilli: number; unitPriceTtcCents: number; unitPriceHtCents: number; vatRateBp: number; totalTtcCents: number; totalHtCents: number };
export type History = { id: string; version: number; action: string; userName: string; createdAt: string; changes: { field: string; before: string; after: string }[] };
export type Reconciliation = { checked: boolean; checkedAt: string | null; checkedByName: string; note: string; invoiceVersionAtCheck: number | null };
export type Invoice = {
  id: string; companyId: string; number: string; issueDate: string; status: Status; paymentMethod: string; chequeBatch: string; notes: string;
  clientId: string | null; clientName: string; clientSnapshot: Omit<Client, "id" | "notes" | "archived">;
  companySnapshot: Omit<Company, "id" | "logoMime" | "numberPrefix" | "numberSeparator" | "seqDigits" | "archived">;
  currencyLabel: string; vatRateBp: number; totalHtCents: number; totalVatCents: number; totalTtcCents: number; version: number;
  createdAt: string; updatedAt: string; lines?: InvoiceLine[]; history?: History[]; reconciliation?: Reconciliation | null;
};

export const STATUS_LABEL: Record<Status, string> = { NON_PAYEE: "Non payée", PAYEE: "Payée" };
export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Administrateur", EDITOR: "Écriture & lecture", READER: "Lecture seule" };
export const PAYMENT_METHODS = ["Virement", "Chèque", "Espèces", "Effet", "Carte bancaire"];
