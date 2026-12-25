"use client";
// Tri et pagination dans le navigateur pour les listes gardées en mémoire (produits, clients).
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";

export const PER_PAGE = 20;
type Sort = { by: string; dir: "asc" | "desc" };
const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/** `by: ""` garde l'ordre du serveur. `rows` = liste déjà filtrée ; le tri porte sur toute la liste, puis on découpe la page. `keys` : constante du module. */
export function useSortPage<T>(rows: T[] | undefined, keys: Record<string, (r: T) => string | number>, initial: Sort) {
  const [sort, setSort] = useState(initial);
  const [page, setPage] = useState(1);
  const sorted = useMemo(() => {
    const get = keys[sort.by];
    if (!rows || !get) return rows;
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      return sign * (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y)));
    });
  }, [rows, sort, keys]);
  const pages = Math.max(1, Math.ceil((sorted?.length ?? 0) / PER_PAGE));
  const current = Math.min(page, pages);
  return {
    sort, page: current, pages, setPage,
    shown: sorted?.slice((current - 1) * PER_PAGE, current * PER_PAGE),
    sortBy: (by: string) => { setSort((s) => ({ by, dir: s.by === by && s.dir === "asc" ? "desc" : "asc" })); setPage(1); },
  };
}

export function SortTh({ k, label, t, right }: { k: string; label: string; t: { sort: Sort; sortBy: (k: string) => void }; right?: boolean }) {
  const on = t.sort.by === k;
  return (
    <th className={right ? "right" : ""} aria-sort={on ? (t.sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <button className="th-sort" onClick={() => t.sortBy(k)}>
        {label}{on && (t.sort.dir === "asc" ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden /> : <ChevronDown size={14} strokeWidth={1.5} aria-hidden />)}
      </button>
    </th>
  );
}

export function Pager({ total, noun, page, pages, setPage }: { total: number; noun: string; page: number; pages: number; setPage: (p: number) => void }) {
  return (
    <div className="row" style={{ marginTop: 12 }}>
      <span className="muted small">{total} {noun}(s)</span>
      <div className="spacer" />
      {pages > 1 && <>
        <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden />Précédent</button>
        <span className="small">Page {page} / {pages}</span>
        <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivant<ChevronRight size={16} strokeWidth={1.5} aria-hidden /></button>
      </>}
    </div>
  );
}
