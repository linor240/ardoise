// Où vivent les carnets.
//  • Mode « autonome » (site en ligne, https) : dans l'iPad (IndexedDB), synchronisés avec le PC par le relais.
//  • Mode « PC » (page servie par l'appli PC, http) : dans Documents\Ardoise, via l'API du PC.
import { api, cle } from './commun.js';

export const AUTONOME = location.protocol === 'https:' || new URLSearchParams(location.search).has('autonome');

// ------------------------------------------------------------------ IndexedDB
let dbP;
function db() {
  return dbP ??= new Promise((ok, ko) => {
    const r = indexedDB.open('ardoise', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function tx(mode, f) {
  const d = await db();
  return new Promise((ok, ko) => {
    const t = d.transaction('docs', mode), s = t.objectStore('docs');
    const r = f(s);
    t.oncomplete = () => ok(r?.result);
    t.onerror = () => ko(t.error);
  });
}
/** Entrée brute : { id, meta, doc, mini } — meta.modifie en secondes, meta.supprime pour une suppression. */
export const brut = id => tx('readonly', s => s.get(id));
export const brutTous = () => tx('readonly', s => s.getAll());
export const brutEcrire = e => tx('readwrite', s => s.put(e));

// Demande à Safari de ne pas effacer les données de l'appli quand l'iPad manque de place.
if (AUTONOME) navigator.storage?.persist?.().catch(() => {});

const auChangement = new Set();
export const surChangement = f => auChangement.add(f);
const prevenir = id => auChangement.forEach(f => f(id));

// ------------------------------------------------------------------ interface commune
export async function liste() {
  if (!AUTONOME) return api('/api/docs');
  const tous = await brutTous();
  return tous.filter(e => !e.meta.supprime).map(e => e.meta).sort((a, b) => b.modifie - a.modifie);
}

export async function lire(id) {
  if (!AUTONOME) return api('/api/docs/' + id);
  const e = await brut(id);
  if (!e) throw new Error('introuvable');
  return e.doc;
}

/** mini : image data:URL de la vignette (facultative : on garde l'ancienne). */
export async function ecrire(meta, doc, mini) {
  meta = { ...meta, modifie: Date.now() / 1000 };
  if (!AUTONOME) {
    await api('/api/docs/' + meta.id, { methode: 'PUT', corps: { meta, doc, miniature: mini } });
    return meta;
  }
  const ancien = await brut(meta.id);
  await brutEcrire({ id: meta.id, meta, doc, mini: mini || ancien?.mini || '' });
  prevenir(meta.id);
  return meta;
}

export async function supprimer(id) {
  if (!AUTONOME) return api('/api/docs/' + id, { methode: 'DELETE' });
  const e = await brut(id); if (!e) return;
  // on garde une trace (sans le contenu) pour que la suppression parte aussi vers le PC
  await brutEcrire({ id, meta: { ...e.meta, supprime: true, modifie: Date.now() / 1000 }, doc: null, mini: '' });
  prevenir(id);
}

const urlsMini = new Map();
export async function miniature(meta) {
  if (!AUTONOME) return `/api/miniature/${meta.id}?k=${encodeURIComponent(cle())}&t=${meta.modifie}`;
  const e = await brut(meta.id);
  return e?.mini || '';
}
