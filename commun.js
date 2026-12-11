// Outils partagés : clé d'accès, appels au PC, réglages, fenêtres, messages.

export const $ = s => document.querySelector(s);
export const el = (tag, props = {}, ...enfants) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of enfants) e.append(c);
  return e;
};

// ------------------------------------------------------------------ clé
(() => {
  const u = new URL(location.href);
  const k = u.searchParams.get('k');
  if (k) {
    localStorage.setItem('ardoise-cle', k);
    u.searchParams.delete('k');
    history.replaceState(null, '', u.pathname + u.search);
  }
})();
export const cle = () => localStorage.getItem('ardoise-cle') || '';

export async function api(chemin, { methode = 'GET', corps } = {}) {
  const r = await fetch(chemin, {
    method: methode,
    headers: { 'X-Ardoise-Cle': cle(), ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  if (!r.ok) throw new Error(r.status === 401 ? 'clé refusée' : `erreur ${r.status}`);
  return r.headers.get('content-type')?.includes('json') ? r.json() : r;
}

// ------------------------------------------------------------------ réglages
export const RACCOURCIS_DEFAUT = `Annuler = ctrl+z
Refaire = ctrl+y
Pinceau = b
Gomme = e
Pipette = i
Taille − = [
Taille + = ]
Enregistrer = ctrl+s`;

const DEFAUT = {
  courbe: 1, doigt: false, lissage: 0.2, couleur: '#1f2a44', recentes: [],
  tailles: {}, opac: {}, raccourcis: RACCOURCIS_DEFAUT,
};
export const reglages = { ...DEFAUT, ...JSON.parse(localStorage.getItem('ardoise-reglages') || '{}') };
export const sauverReglages = () => localStorage.setItem('ardoise-reglages', JSON.stringify(reglages));
/** Courbe de pression : >1 = il faut appuyer plus fort, <1 = plus sensible. */
export const pression = p => Math.min(1, Math.max(0.02, Math.pow(p, reglages.courbe)));

// ------------------------------------------------------------------ interface
let toastT;
export function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('vu');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('vu'), ms);
}

/** Petite fenêtre de formulaire. champs : [{nom, label, type, valeur, options, aide, liste}] */
export function modale(titre, champs) {
  return new Promise(res => {
    $('#m-titre').textContent = titre;
    const box = $('#m-champs'); box.innerHTML = '';
    for (const c of champs) {
      const d = el('div', { className: 'champ' });
      let input;
      if (c.type === 'select') {
        input = el('select');
        for (const [v, l] of c.options) input.append(el('option', { value: v, textContent: l }));
        input.value = c.valeur ?? c.options[0][0];
      } else if (c.type === 'textarea') {
        input = el('textarea', { value: c.valeur ?? '' });
      } else if (c.type === 'checkbox') {
        input = el('input', { type: 'checkbox', checked: !!c.valeur });
        d.style.flexDirection = 'row'; d.style.alignItems = 'center';
      } else {
        input = el('input', { type: c.type || 'text', value: c.valeur ?? '' });
        if (c.min !== undefined) Object.assign(input, { min: c.min, max: c.max, step: c.step });
        if (c.liste) {
          const id = 'dl-' + c.nom;
          input.setAttribute('list', id);
          d.append(el('datalist', { id }, ...c.liste.map(v => el('option', { value: v }))));
        }
      }
      input.name = c.nom;
      if (c.type === 'checkbox') d.append(input, el('label', { textContent: c.label }));
      else d.append(el('label', { textContent: c.label }), input);
      if (c.aide) d.append(el('div', { className: 'aide', textContent: c.aide }));
      box.append(d);
    }
    const m = $('#modale'), f = $('#m-form');
    const fermer = v => { m.classList.add('cache'); f.onsubmit = null; $('#m-annuler').onclick = null; res(v); };
    f.onsubmit = e => {
      e.preventDefault();
      const o = {};
      for (const c of champs) {
        const i = f.elements[c.nom];
        o[c.nom] = c.type === 'checkbox' ? i.checked : c.type === 'range' || c.type === 'number' ? +i.value : i.value;
      }
      fermer(o);
    };
    $('#m-annuler').onclick = () => fermer(null);
    m.classList.remove('cache');
    const premier = box.querySelector('input:not([type=checkbox]),select,textarea');
    if (premier && premier.type === 'text') setTimeout(() => premier.focus(), 50);
  });
}

export function montrer(id) {
  for (const s of document.querySelectorAll('.ecran')) s.classList.toggle('cache', s.id !== id);
}
