"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

// Clients et produits (quelques centaines) chargés une fois et gardés en mémoire, archivés compris : la recherche
// et les filtres se font dans le navigateur, sans attendre le serveur. Rechargés en fond à chaque ouverture
// d'une page qui les utilise, et après chaque modification.
type Path = "/clients" | "/products";
const data: Partial<Record<Path, unknown[]>> = {};
const pending: Partial<Record<Path, Promise<unknown[]>>> = {};

/** `fresh` : ne pas réutiliser un chargement déjà en cours (lancé avant une modification). */
export function refreshList(path: Path, fresh = false) {
  if (fresh) pending[path] = undefined;
  const p: Promise<unknown[]> = (pending[path] ??= api<unknown[]>(path + "?archived=all")
    .then((r) => (data[path] = r))
    .finally(() => { if (pending[path] === p) pending[path] = undefined; }));
  return p;
}

/** Recherche parmi les éléments actifs (non archivés). */
export async function searchList<T extends { archived?: boolean }>(path: Path, q: string, text: (item: T) => string): Promise<T[]> {
  const all = ((data[path] ?? (await refreshList(path))) as T[]).filter((it) => !it.archived);
  const n = q.trim().toLowerCase();
  return n ? all.filter((it) => text(it).toLowerCase().includes(n)) : all;
}

/** Liste complète : affichée tout de suite si déjà chargée, puis rafraîchie en fond. */
export function useList<T>(path: Path) {
  const [items, setItems] = useState(data[path] as T[] | undefined);
  const [error, setError] = useState("");
  const reload = useCallback((fresh = false) => {
    refreshList(path, fresh).then((r) => { setItems(r as T[]); setError(""); }).catch((e) => setError(e.message));
  }, [path]);
  useEffect(() => reload(), [reload]);
  return { items, error, reload: () => reload(true) };
}
