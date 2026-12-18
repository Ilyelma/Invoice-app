"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";

/** Champ de recherche avec liste déroulante navigable au clavier (↑ ↓ Entrée Échap). */
export function Combo<T>({ placeholder, search, render, onPick, inputRef, initialText = "", clearOnPick = false, ariaLabel }: {
  placeholder: string;
  search: (q: string) => Promise<T[]>;
  render: (item: T) => ReactNode;
  onPick: (item: T) => void;
  inputRef?: Ref<HTMLInputElement>;
  initialText?: string;
  clearOnPick?: boolean;
  ariaLabel: string;
}) {
  const [text, setText] = useState(initialText);
  const [items, setItems] = useState<T[]>([]);
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const seq = useRef(0);

  useEffect(() => setText(initialText), [initialText]);
  useEffect(() => {
    if (!open) return;
    const n = ++seq.current;
    const t = setTimeout(() => search(text).then((r) => { if (n === seq.current) { setItems(r.slice(0, 30)); setHl(0); } }).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [text, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (item: T) => { onPick(item); setOpen(false); if (clearOnPick) setText(""); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHl((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && open && items[hl]) { e.preventDefault(); pick(items[hl]); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className="combo">
      <input ref={inputRef} value={text} placeholder={placeholder} aria-label={ariaLabel} style={{ width: "100%" }}
        role="combobox" aria-expanded={open} aria-autocomplete="list"
        onChange={(e) => { setText(e.target.value); setItems([]); setOpen(true); }} // vide la liste : Entrée ne choisit jamais un résultat périmé
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {open && items.length > 0 && (
        <ul className="combo-list" role="listbox">
          {items.map((it, i) => (
            <li key={i} role="option" aria-selected={i === hl} className={i === hl ? "hl" : ""} onMouseDown={(e) => { e.preventDefault(); pick(it); }} onMouseEnter={() => setHl(i)}>
              {render(it)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
