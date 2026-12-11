// Synchronisation iPad ↔ PC par le relais Cloudflare, sans être sur le même réseau.
// Chaque document part compressé puis chiffré (AES-GCM) avec une clé tirée du secret d'appairage :
// le relais ne voit que des octets illisibles. Le plus récent gagne, document par document.
import { AUTONOME, brut, brutTous, brutEcrire, surChangement } from './stockage.js';

export const RELAIS = 'https://ardoise-relais.lagon-app.workers.dev';
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const etat = { appaire: false, derniere: 0, erreur: '', enCours: false, pc: '' };
const ecouteurs = new Set();
export const surEtat = f => ecouteurs.add(f);
const signaler = () => ecouteurs.forEach(f => f(etat));

let cles = null; // { espace, aes }
/** Le document ouvert dans l'éditeur n'est jamais remplacé sous les yeux : il part au relais à la fermeture. */
export let ouvert = null;
export const marquerOuvert = id => { ouvert = id; };

// ------------------------------------------------------------------ appairage
export function secret() { return localStorage.getItem('ardoise-secret') || ''; }
export function adressePC() { return localStorage.getItem('ardoise-pc') || ''; }

/** Lit « #appairer=<secret>&pc=<ip:port>&k=<clé> » laissé par le QR code du PC. */
export function lireAppairage() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('appairer')) return false;
  localStorage.setItem('ardoise-secret', h.get('appairer').toLowerCase());
  if (h.get('pc')) localStorage.setItem('ardoise-pc', h.get('pc'));
  if (h.get('k')) localStorage.setItem('ardoise-cle', h.get('k'));
  history.replaceState(null, '', location.pathname + location.search);
  cles = null;
  return true;
}

export function oublier() {
  localStorage.removeItem('ardoise-secret'); cles = null; etat.appaire = false; signaler();
}

async function preparer() {
  const s = secret();
  etat.appaire = !!s; etat.pc = adressePC();
  if (!s) return null;
  if (cles?.s === s) return cles;
  const espace = hex(await crypto.subtle.digest('SHA-256', enc.encode('ardoise-espace:' + s))).slice(0, 32);
  const brute = await crypto.subtle.digest('SHA-256', enc.encode('ardoise-cle:' + s));
  const aes = await crypto.subtle.importKey('raw', brute, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return (cles = { s, espace, aes });
}

// ------------------------------------------------------------------ paquets chiffrés
async function flux(octets, transfo) {
  const r = new Blob([octets]).stream().pipeThrough(transfo);
  return new Uint8Array(await new Response(r).arrayBuffer());
}
async function emballer(entree) {
  const json = enc.encode(JSON.stringify({ meta: entree.meta, doc: entree.doc, mini: entree.mini }));
  const gz = await flux(json, new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cles.aes, gz));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return out;
}
async function deballer(octets) {
  const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets.slice(0, 12) }, cles.aes, octets.slice(12));
  const json = await flux(new Uint8Array(gz), new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(json));
}

// ------------------------------------------------------------------ un tour de synchro
const proche = (a, b) => Math.abs(a - b) < 0.002;

async function envoyer(e) {
  const r = await fetch(`${RELAIS}/v1/${cles.espace}/doc/${e.id}`, {
    method: 'PUT', body: await emballer(e), headers: { 'X-Modifie': String(e.meta.modifie) } });
  if (r.status === 409) return recevoir(e.id);
  if (!r.ok) throw new Error('relais ' + r.status);
}
async function recevoir(id) {
  const r = await fetch(`${RELAIS}/v1/${cles.espace}/doc/${id}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('relais ' + r.status);
  const p = await deballer(new Uint8Array(await r.arrayBuffer()));
  await brutEcrire({ id, meta: p.meta, doc: p.doc, mini: p.mini || '' });
  return true;
}

let tourP = null;
export function synchroniser() {
  return tourP ??= (async () => {
    try {
      if (!AUTONOME || !(await preparer())) return;
      if (!navigator.onLine) { etat.erreur = 'hors ligne'; return; }
      etat.enCours = true; signaler();
      const r = await fetch(`${RELAIS}/v1/${cles.espace}/index`, { cache: 'no-store' });
      if (!r.ok) throw new Error('relais ' + r.status);
      const distants = new Map((await r.json()).map(x => [x.id, x.m]));
      const locaux = new Map((await brutTous()).map(e => [e.id, e]));
      let recus = 0;
      for (const [id, m] of distants) {
        const l = locaux.get(id);
        if (id === ouvert) continue;
        if (!l || (m > l.meta.modifie && !proche(m, l.meta.modifie))) { await recevoir(id); recus++; }
      }
      for (const [id, e] of locaux) {
        const m = distants.get(id);
        if (m === undefined || (e.meta.modifie > m && !proche(m, e.meta.modifie))) await envoyer(e);
      }
      etat.derniere = Date.now(); etat.erreur = '';
      if (recus) window.dispatchEvent(new CustomEvent('ardoise-recu', { detail: recus }));
    } catch (err) {
      etat.erreur = navigator.onLine ? err.message : 'hors ligne';
    } finally {
      etat.enCours = false; tourP = null; signaler();
    }
  })();
}

/** Pousse tout de suite un document (fermeture de l'éditeur). */
export async function pousser(id) {
  if (!AUTONOME || !(await preparer()) || !navigator.onLine) return;
  const e = await brut(id); if (e) { try { await envoyer(e); } catch {} }
}

let attente;
export function demarrer() {
  if (!AUTONOME) return;
  lireAppairage();
  preparer().then(signaler);
  synchroniser();
  setInterval(() => { if (!document.hidden) synchroniser(); }, 45000);
  surChangement(() => { clearTimeout(attente); attente = setTimeout(synchroniser, 15000); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) synchroniser(); else setTimeout(synchroniser, 500); });
  window.addEventListener('online', () => synchroniser());
}
