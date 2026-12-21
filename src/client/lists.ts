import { api } from "./api";

// Clients et produits (quelques centaines) chargés une fois et gardés en mémoire : la recherche se fait
// dans le navigateur, sans attendre le serveur. Rechargés en fond à chaque ouverture du formulaire de facture.
type Path = "/clients" | "/products";
const data: Partial<Record<Path, unknown[]>> = {};
const pending: Partial<Record<Path, Promise<unknown[]>>> = {};

export function refreshList(path: Path) {
  return (pending[path] ??= api<unknown[]>(path)
    .then((r) => (data[path] = r))
    .finally(() => { pending[path] = undefined; }));
}

export async function searchList<T>(path: Path, q: string, text: (item: T) => string): Promise<T[]> {
  const all = (data[path] ?? (await refreshList(path))) as T[];
  const n = q.trim().toLowerCase();
  return n ? all.filter((it) => text(it).toLowerCase().includes(n)) : all;
}
