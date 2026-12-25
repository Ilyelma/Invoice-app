"use client";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { api, qs } from "@/client/api";
import { useSession } from "@/client/session";
import { ErrorBox, useAction, useLoad } from "@/client/ui";
import { ROLE_LABEL, type Category, type Company, type Role, type TaxRate } from "@/client/types";
import { formatInvoiceNumber } from "@/lib/numbering";
import { formatRate, parseCents } from "@/lib/money";

const TEMPLATES = [{ id: "zkmaroc-v1", label: "ZK MAROC (v1)" }, { id: "nextplus-v1", label: "NEXTPLUS (v1)" }, { id: "boxtard-v1", label: "BOXTARD (v1)" }, { id: "thepieces-v1", label: "THE PIECES (v1)" }, { id: "yagored-v1", label: "YAGORED (v1)" }, { id: "classique-v1", label: "Classique (logo + couleur)" }];

export default function SettingsPage() {
  const { isAdmin } = useSession();
  return (
    <>
      <h1>Paramètres</h1>
      <CompanySettings />
      {isAdmin && <Numbering />}
      <TaxRates />
      <Categories />
      <CodePrefixes />
      {isAdmin && <Users />}
      <Password />
      {isAdmin && <Backup />}
    </>
  );
}

function CompanySettings() {
  const { company, isAdmin, reload, setCompanyId } = useSession();
  const [f, setF] = useState<Partial<Company> & { id?: string }>(company);
  const [shownId, setShownId] = useState(company.id);
  if (shownId !== company.id) { setShownId(company.id); setF(company); }
  const act = useAction();
  const [saved, setSaved] = useState("");
  const set = (p: Partial<Company>) => { setF({ ...f, ...p }); setSaved(""); };
  const ro = !isAdmin;

  const save = () => act.run(async () => {
    if (!f.name?.trim() || !f.legalName?.trim()) throw new Error("Le nom et la raison sociale sont obligatoires.");
    const body = { ...f, taxIds: (f.taxIds ?? []).filter((t) => t.label.trim()) };
    const c = await api<Company>(f.id ? `/companies/${f.id}` : "/companies", { method: f.id ? "PUT" : "POST", body });
    await reload();
    setCompanyId(c.id);
    setSaved("Enregistré. Les factures déjà émises gardent les anciennes informations.");
  });
  const remove = () => act.run(async () => {
    if (!confirm(`Supprimer définitivement l'entreprise « ${company.name} » ?\nToutes ses factures et ses dépenses seront supprimées. Seule une sauvegarde permet de revenir en arrière.`)) return;
    if (prompt(`Pour confirmer, tapez le nom de l'entreprise : ${company.name}`)?.trim() !== company.name) return;
    await api(`/companies/${company.id}`, { method: "DELETE" });
    await reload();
  });
  const uploadLogo = (file: File | null) => act.run(async () => {
    const form = new FormData();
    if (file) form.append("logo", file);
    await api(`/companies/${company.id}/logo`, { method: "PUT", form });
    await reload();
  });

  const taxIds = f.taxIds ?? [];
  return (
    <section className="card">
      <div className="page-head">
        <h2 style={{ margin: 0 }}>{f.id ? `Entreprise : ${company.name}` : "Nouvelle entreprise"}</h2>
        <div className="spacer" />
        {isAdmin && f.id && <button className="btn-secondary" onClick={() => setF({ name: "", legalName: "", taxIds: [], color: "#1f4e79", template: "classique-v1", currencyCode: "MAD", currencyLabel: "DH", numberPrefix: "", numberSeparator: "_", seqDigits: 5 })}><Plus size={16} strokeWidth={1.5} aria-hidden />Nouvelle entreprise</button>}
      </div>
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="grid">
          <label>Nom affiché *<input value={f.name ?? ""} onChange={(e) => set({ name: e.target.value })} /></label>
          <label>Raison sociale *<input value={f.legalName ?? ""} onChange={(e) => set({ legalName: e.target.value })} /></label>
          <label className="wide">Adresse<input value={f.address ?? ""} onChange={(e) => set({ address: e.target.value })} /></label>
          <label>Ville<input value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} /></label>
          <label>E-mail<input value={f.email ?? ""} onChange={(e) => set({ email: e.target.value })} /></label>
          <label>Téléphone<input value={f.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} /></label>
          {taxIds.map((t, i) => (
            <div key={i} className="row">
              <input value={t.label} onChange={(e) => set({ taxIds: taxIds.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ width: 72 }} aria-label="Identifiant" />
              <input value={t.value} onChange={(e) => set({ taxIds: taxIds.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} style={{ flex: 1 }} aria-label="Valeur" />
              <button type="button" className="btn-ghost" onClick={() => set({ taxIds: taxIds.filter((_, j) => j !== i) })} aria-label="Retirer"><X size={16} strokeWidth={1.5} aria-hidden /></button>
            </div>
          ))}
          <div><button type="button" className="btn-ghost" onClick={() => set({ taxIds: [...taxIds, { label: "", value: "" }] })}><Plus size={16} strokeWidth={1.5} aria-hidden />Identifiant fiscal (RC, IF, ICE)</button></div>
          <label className="wide">Coordonnées bancaires<textarea value={f.bankDetails ?? ""} onChange={(e) => set({ bankDetails: e.target.value })} /></label>
          <label className="wide">Mentions légales<textarea value={f.legalMentions ?? ""} onChange={(e) => set({ legalMentions: e.target.value })} /></label>
          <label>Modèle de facture
            <select value={f.template} onChange={(e) => set({ template: e.target.value })}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </label>
          <label>Couleur<input type="color" value={f.color ?? "#1f4e79"} onChange={(e) => set({ color: e.target.value })} /></label>
          <label>Devise (code ISO)<input value={f.currencyCode ?? ""} onChange={(e) => set({ currencyCode: e.target.value.toUpperCase() })} maxLength={3} /></label>
          <label>Libellé devise<input value={f.currencyLabel ?? ""} onChange={(e) => set({ currencyLabel: e.target.value })} /></label>
          <label>Préfixe des numéros<input value={f.numberPrefix ?? ""} onChange={(e) => set({ numberPrefix: e.target.value })} placeholder="ex. FA-" /></label>
          <label>Séparateur<input value={f.numberSeparator ?? ""} onChange={(e) => set({ numberSeparator: e.target.value })} maxLength={3} /></label>
          <label>Chiffres du compteur<input type="number" min={1} max={10} value={f.seqDigits ?? 5} onChange={(e) => set({ seqDigits: +e.target.value })} /></label>
          <div className="wide alert alert-warn small">Changer le préfixe, le séparateur ou le nombre de chiffres en cours d'année : les numéros déjà émis ne suivent plus le format, ils ne sont plus reconnus et tous les numéros précédents apparaissent « libres ». À faire de préférence au 1er janvier.</div>
          <div className="small muted" style={{ alignSelf: "end" }}>Aperçu : <strong>{formatInvoiceNumber({ numberPrefix: f.numberPrefix ?? "", numberSeparator: f.numberSeparator ?? "", seqDigits: f.seqDigits || 1 }, new Date().getFullYear(), 1)}</strong> (compteur remis à 1 chaque année)</div>
        </div>
      </fieldset>
      {f.id && f.template === "classique-v1" && isAdmin && (
        <div className="row" style={{ marginTop: 12 }}>
          {company.logoMime && <img src={`/api/companies/${company.id}/logo?${Date.now()}`} alt="Logo" style={{ maxHeight: 48 }} />}
          <label>Logo (PNG/JPEG, 500 Ko max)<input type="file" accept="image/png,image/jpeg" onChange={(e) => uploadLogo(e.target.files?.[0] ?? null)} /></label>
          {company.logoMime && <button className="btn-ghost" onClick={() => uploadLogo(null)}>Retirer le logo</button>}
        </div>
      )}
      <ErrorBox error={act.error} />
      {saved && <div className="alert alert-ok">{saved}</div>}
      {isAdmin && <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={save} disabled={act.busy}>Enregistrer</button>
        {!f.id && <button className="btn-secondary" onClick={() => setF(company)}>Annuler</button>}
        {f.id && <><div className="spacer" /><button className="btn-danger" onClick={remove} disabled={act.busy}>Supprimer l'entreprise</button></>}
      </div>}
    </section>
  );
}

function Numbering() {
  const { company } = useSession();
  const [year, setYear] = useState(new Date().getFullYear());
  const { data, error, reload } = useLoad(() => api<{ startValue: number; lastValue: number; suggestion: string; free: string[] }>(`/companies/${company.id}/numbering` + qs({ year })), [company.id, year]);
  const [start, setStart] = useState("");
  const act = useAction();
  const save = () => act.run(async () => {
    const v = Number(start);
    if (!Number.isInteger(v) || v < 1) throw new Error("Saisissez un entier supérieur ou égal à 1.");
    await api(`/companies/${company.id}/numbering`, { method: "PUT", body: { year, startValue: v } });
    setStart(""); reload();
  });
  return (
    <section className="card">
      <h2>Numérotation {company.name}</h2>
      <div className="row">
        <label>Année<input type="number" value={year} onChange={(e) => setYear(+e.target.value)} style={{ width: 100 }} /></label>
        {data && <span className="small">Premier numéro géré : <strong>{data.startValue}</strong> · dernier attribué : <strong>{data.lastValue || "aucun"}</strong> · prochain proposé : <strong>{data.suggestion}</strong></span>}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <label>Commencer la numérotation {year} à<input type="number" min={1} value={start} onChange={(e) => setStart(e.target.value)} placeholder="ex. 120" style={{ width: 140 }} /></label>
        <button className="btn-secondary" onClick={save} disabled={!start || act.busy} style={{ alignSelf: "end" }}>Appliquer</button>
      </div>
      <p className="muted small">Utile si des factures {year} ont déjà été émises hors de l'application : les numéros avant ce départ ne sont pas proposés comme « libres ».</p>
      <ErrorBox error={error || act.error} />
    </section>
  );
}

function TaxRates() {
  const { taxRates, isAdmin, reload } = useSession();
  const [label, setLabel] = useState("");
  const [rate, setRate] = useState("");
  const act = useAction();
  const save = (t: TaxRate | null, patch: Partial<TaxRate>) => act.run(async () => {
    if (t) await api(`/tax-rates/${t.id}`, { method: "PUT", body: { ...t, ...patch } });
    else {
      const bp = parseCents(rate); // « 5,5 » → 550 points de base
      if (bp === null || bp > 10000) throw new Error("Taux invalide (ex. 20 ou 5,5).");
      if (!label.trim()) throw new Error("Le libellé est obligatoire.");
      await api("/tax-rates", { body: { label, rateBp: bp } });
      setLabel(""); setRate("");
    }
    await reload();
  });
  return (
    <section className="card">
      <h2>Taux de TVA</h2>
      <table>
        <thead><tr><th>Libellé</th><th>Taux</th><th>Par défaut</th><th>Actif</th></tr></thead>
        <tbody>
          {taxRates.map((t) => (
            <tr key={t.id}>
              <td>{t.label}</td><td>{formatRate(t.rateBp)}</td>
              <td><input type="radio" name="default-rate" checked={t.isDefault} disabled={!isAdmin} onChange={() => save(t, { isDefault: true })} aria-label={`${t.label} par défaut`} /></td>
              <td><input type="checkbox" checked={t.active} disabled={!isAdmin} onChange={(e) => save(t, { active: e.target.checked })} aria-label={`${t.label} actif`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {isAdmin && (
        <div className="row" style={{ marginTop: 12 }}>
          <input placeholder="Libellé (ex. TVA 14 %)" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Libellé" />
          <input placeholder="Taux en %" value={rate} onChange={(e) => setRate(e.target.value)} style={{ width: 100 }} aria-label="Taux en %" inputMode="decimal" />
          <button className="btn-secondary" onClick={() => save(null, {})} disabled={act.busy}><Plus size={16} strokeWidth={1.5} aria-hidden />Ajouter</button>
        </div>
      )}
      <p className="muted small">Une facture ne peut contenir qu'un seul taux. Un taux utilisé ne se modifie pas : désactivez-le et créez-en un nouveau.</p>
      <ErrorBox error={act.error} />
    </section>
  );
}

type UserRow = { id: string; login: string; name: string; role: Role; active: boolean };

function Users() {
  const { me } = useSession();
  const { data, error, reload } = useLoad(() => api<UserRow[]>("/users"), []);
  const [form, setForm] = useState<(Partial<UserRow> & { password?: string }) | null>(null);
  const act = useAction();
  const save = () => act.run(async () => {
    const f = form!;
    if (!f.id && (f.password ?? "").length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
    await api(f.id ? `/users/${f.id}` : "/users", { method: f.id ? "PUT" : "POST", body: { ...f, password: f.password || undefined } });
    setForm(null); reload();
  });
  const remove = (u: UserRow) => act.run(async () => {
    if (!confirm(`Supprimer le compte ${u.login} ?`)) return;
    await api(`/users/${u.id}`, { method: "DELETE" }); reload();
  });
  return (
    <section className="card">
      <div className="page-head"><h2 style={{ margin: 0 }}>Utilisateurs</h2><div className="spacer" />
        <button className="btn-secondary" onClick={() => setForm({ login: "", name: "", role: "EDITOR", active: true, password: "" })}><Plus size={16} strokeWidth={1.5} aria-hidden />Utilisateur</button></div>
      <table>
        <thead><tr><th>Identifiant</th><th>Nom</th><th>Rôle</th><th>Actif</th><th /></tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id}><td>{u.login}</td><td>{u.name}</td><td>{ROLE_LABEL[u.role]}</td><td>{u.active ? "Oui" : "Non"}</td>
              <td className="right"><button className="btn-ghost" onClick={() => setForm({ ...u, password: "" })}>Modifier</button>
                {u.id !== me.id && <button className="btn-ghost" onClick={() => remove(u)}>Supprimer</button>}</td></tr>
          ))}
        </tbody>
      </table>
      {form && (
        <form className="grid" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label>Identifiant<input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} autoComplete="off" /></label>
          <label>Nom<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Rôle<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>{form.id ? "Nouveau mot de passe (facultatif)" : "Mot de passe"}<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></label>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Compte actif</label>
          <div className="row"><button className="btn" disabled={act.busy}>Enregistrer</button><button type="button" className="btn-secondary" onClick={() => setForm(null)}>Annuler</button></div>
        </form>
      )}
      <ErrorBox error={error || act.error} />
    </section>
  );
}

function Password() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const act = useAction();
  const save = () => act.run(async () => {
    if (next.length < 8) throw new Error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
    await api("/auth/password", { method: "PUT", body: { current, next } });
    setCurrent(""); setNext(""); setDone(true);
  });
  return (
    <section className="card">
      <h2>Mon mot de passe</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input type="password" placeholder="Mot de passe actuel" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" aria-label="Mot de passe actuel" />
        <input type="password" placeholder="Nouveau (8 caractères min.)" value={next} onChange={(e) => { setNext(e.target.value); setDone(false); }} autoComplete="new-password" aria-label="Nouveau mot de passe" />
        <button className="btn-secondary" disabled={act.busy || !current || !next}>Changer</button>
      </form>
      {done && <div className="alert alert-ok">Mot de passe modifié.</div>}
      <ErrorBox error={act.error} />
    </section>
  );
}

function Backup() {
  const act = useAction();
  const [msg, setMsg] = useState("");
  const restore = (file: File | undefined) => act.run(async () => {
    if (!file) return;
    if (!confirm("Restaurer cette sauvegarde ?\nTOUTES les données actuelles (factures, clients, produits, utilisateurs…) seront remplacées.")) return;
    const form = new FormData();
    form.append("file", file);
    await api("/backup", { method: "POST", form });
    setMsg("Sauvegarde restaurée. Reconnectez-vous.");
    setTimeout(() => (window.location.href = "/login"), 1500);
  });
  return (
    <section className="card">
      <h2>Sauvegarde de la base</h2>
      <div className="row">
        <a className="btn-secondary" href="/api/backup">Télécharger une sauvegarde complète (JSON)</a>
        <label>Restaurer une sauvegarde<input type="file" accept="application/json,.json" onChange={(e) => restore(e.target.files?.[0])} /></label>
      </div>
      {msg && <div className="alert alert-ok">{msg}</div>}
      <ErrorBox error={act.error} />
    </section>
  );
}

function Categories() {
  const { categories, isAdmin, reload } = useSession();
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const act = useAction();
  const save = (c: Category | null, body: { name: string; position?: number }) => act.run(async () => {
    if (!body.name.trim()) throw new Error("Le nom est obligatoire.");
    await api(c ? `/categories/${c.id}` : "/categories", { method: c ? "PUT" : "POST", body: { position: c?.position ?? 0, ...body } });
    if (!c) setName("");
    await reload();
  });
  const move = (i: number, d: number) => act.run(async () => {
    // Positions renumérotées pour un ordre stable
    const order = categories.map((c) => c.id);
    [order[i], order[i + d]] = [order[i + d], order[i]];
    await Promise.all(order.map((id, k) => { const c = categories.find((x) => x.id === id)!; return c.position === k + 1 ? null : api(`/categories/${id}`, { method: "PUT", body: { name: c.name, position: k + 1 } }); }));
    await reload();
  });
  const remove = (c: Category) => act.run(async () => {
    if (!confirm(`Supprimer la catégorie « ${c.name} » ?`)) return;
    await api(`/categories/${c.id}`, { method: "DELETE" });
    await reload();
  });
  return (
    <section className="card">
      <h2>Catégories de produits</h2>
      <table>
        <thead><tr><th>Ordre</th><th>Nom</th><th className="right">Produits</th><th /></tr></thead>
        <tbody>
          {categories.map((c, i) => (
            <tr key={c.id}>
              <td style={{ whiteSpace: "nowrap" }}>
                <button className="btn-ghost" disabled={!isAdmin || i === 0} onClick={() => move(i, -1)} aria-label={`Monter ${c.name}`}><ArrowUp size={16} strokeWidth={1.5} aria-hidden /></button>
                <button className="btn-ghost" disabled={!isAdmin || i === categories.length - 1} onClick={() => move(i, 1)} aria-label={`Descendre ${c.name}`}><ArrowDown size={16} strokeWidth={1.5} aria-hidden /></button>
              </td>
              <td>
                {isAdmin ? (
                  <input value={edit[c.id] ?? c.name} aria-label={`Nom de la catégorie ${c.name}`}
                    onChange={(e) => setEdit({ ...edit, [c.id]: e.target.value })}
                    onBlur={(e) => e.target.value !== c.name && save(c, { name: e.target.value })} />
                ) : c.name}
              </td>
              <td className="right">{c._count?.products ?? 0}</td>
              <td className="right">{isAdmin && <button className="btn-ghost" onClick={() => remove(c)}>Supprimer</button>}</td>
            </tr>
          ))}
          {!categories.length && <tr><td colSpan={4} className="muted">Aucune catégorie.</td></tr>}
        </tbody>
      </table>
      {isAdmin && (
        <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); save(null, { name }); }}>
          <input placeholder="Nouvelle catégorie" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nouvelle catégorie" />
          <button className="btn-secondary" disabled={act.busy}><Plus size={16} strokeWidth={1.5} aria-hidden />Ajouter</button>
        </form>
      )}
      <p className="muted small">L'ordre est celui de la saisie par catégorie et de la liste des produits. Une catégorie utilisée par des produits ne peut pas être supprimée : changez d'abord leur catégorie.</p>
      <ErrorBox error={act.error} />
    </section>
  );
}

type Prefixes = { clientPrefix: string; clientDigits: number; productPrefix: string; productDigits: number };

function CodePrefixes() {
  const { isAdmin } = useSession();
  const { data, error, setData } = useLoad(() => api<Prefixes>("/settings"), []);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  if (!data) return <ErrorBox error={error} />;
  const set = (p: Partial<Prefixes>) => { setData({ ...data, ...p }); setSaved(false); };
  const example = (prefix: string, digits: number) => prefix + "1".padStart(Math.min(Math.max(digits || 1, 1), 10), "0");
  const save = () => act.run(async () => {
    setData(await api<Prefixes>("/settings", { method: "PUT", body: data }));
    setSaved(true);
  });
  return (
    <section className="card">
      <h2>Codes clients et références produits</h2>
      <fieldset disabled={!isAdmin} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 200px))" }}>
          <label>Préfixe des codes clients<input value={data.clientPrefix} maxLength={10} onChange={(e) => set({ clientPrefix: e.target.value })} /></label>
          <label>Chiffres<input type="number" min={1} max={10} value={data.clientDigits} onChange={(e) => set({ clientDigits: +e.target.value })} /></label>
          <div className="small muted" style={{ alignSelf: "end", paddingBottom: 8 }}>Exemple : <span className="num">{example(data.clientPrefix, data.clientDigits)}</span></div>
          <label>Préfixe des références produits<input value={data.productPrefix} maxLength={10} onChange={(e) => set({ productPrefix: e.target.value })} /></label>
          <label>Chiffres<input type="number" min={1} max={10} value={data.productDigits} onChange={(e) => set({ productDigits: +e.target.value })} /></label>
          <div className="small muted" style={{ alignSelf: "end", paddingBottom: 8 }}>Exemple : <span className="num">{example(data.productPrefix, data.productDigits)}</span></div>
        </div>
      </fieldset>
      <p className="muted small">Communs à toutes les entreprises. Utilisés pour proposer le code d'un nouveau client, la référence d'un nouveau produit et les références créées par l'import Excel. Les codes déjà attribués ne changent pas ; le compteur repart après le plus grand code existant avec ce préfixe.</p>
      <ErrorBox error={act.error} />
      {saved && <div className="alert alert-ok">Enregistré</div>}
      {isAdmin && <button className="btn" onClick={save} disabled={act.busy}>Enregistrer</button>}
    </section>
  );
}
