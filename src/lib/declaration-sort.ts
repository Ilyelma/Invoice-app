// Tri du tableau de la déclaration, partagé par la page et les exports (même ordre à l'écran et dans le fichier).
type SortableRow = {
  number: string; issueDate: Date | string; clientName: string; status: string; paymentMethod: string; chequeBatch: string; note: string;
  checked: boolean; checkedAt: Date | string | null; htCents: bigint | number; vatCents: bigint | number; ttcCents: bigint | number;
};
export const DECLARATION_SORTS = ["tick", "number", "date", "client", "ht", "tva", "ttc", "status", "payment", "batch", "checkedAt", "note"] as const;

const time = (d: Date | string | null) => (d === null ? -Infinity : new Date(d).getTime());
const value = (r: SortableRow, key: string): string | number => {
  switch (key) {
    case "tick": return r.checked ? 1 : 0;
    case "date": return time(r.issueDate);
    case "client": return r.clientName;
    case "ht": return Number(r.htCents);
    case "tva": return Number(r.vatCents);
    case "ttc": return Number(r.ttcCents);
    case "status": return r.status;
    case "payment": return r.paymentMethod;
    case "batch": return r.chequeBatch;
    case "checkedAt": return time(r.checkedAt);
    case "note": return r.note;
    default: return r.number;
  }
};

/** Copie triée ; à valeur égale, l'ordre d'origine (date puis numéro) est gardé. */
export function sortDeclarationRows<T extends SortableRow>(rows: T[], key: string, dir: "asc" | "desc"): T[] {
  if (!(DECLARATION_SORTS as readonly string[]).includes(key)) return rows;
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a, key), y = value(b, key);
    return sign * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true }));
  });
}
