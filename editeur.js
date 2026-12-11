// Éditeur : carnets de notes (pages, papier Seyès…) et dessins (calques, pinceaux).
// Interface : barre du haut (galerie, actions, sélection | outils récents, pinceaux, gomme, calques, couleur),
// barre latérale (taille, pipette, opacité, annuler, rétablir), panneaux opaques lisibles sur page blanche.
import { OUTILS, dessinerMorceaux, composer, rendreCalque, dessinerPapier } from './moteur.js';
import { $, el, api, toast, modale, reglages, sauverReglages, pression, montrer } from './commun.js';
import * as stock from './stockage.js';
import { pdfDepuisJpeg } from './pdf.js';
import { ico } from './icones.js';
import { creerSelecteur } from './couleur.js';
import { reconnaitre, remettreAEchelle } from './formes.js';

const MAX_CALQUES = 12;
const PINCEAUX_CATS = [
  ['ecriture', 'Écriture', 'stylo', ['stylo', 'crayon', 'feutre', 'surligneur']],
  ['peinture', 'Peinture', 'pinceau', ['pinceau', 'aquarelle', 'aerographe']],
  ['texture', 'Texture', 'fusain', ['fusain', 'plume']],
  ['outils', 'Outils', 'remplir', ['remplir']],
];
const SPECIAUX = new Set(['gomme', 'pipette', 'lasso']);
const estPinceau = k => !SPECIAUX.has(k) && !!OUTILS[k];
const disponible = k => OUTILS[k] && !(OUTILS[k].art && E.doc?.genre === 'notes');

const E = {
  meta: null, doc: null, page: 0, calque: 0, outil: 'stylo', precedent: 'stylo', dernierPinceau: 'stylo',
  vue: { x: 0, y: 0, s: 1, r: 0 }, R: 1, cv: null, hist: [], refaire: [],
  sale: false, timer: null, enregistrement: null, quitter: null, sortie: false,
  modifTenu: false, modifUtilise: false, calqueOpts: false,
};
const scene = $('#scene'), pageEl = $('#page'), editeur = $('#editeur');
let zone = scene.getBoundingClientRect();
const majZone = () => { zone = scene.getBoundingClientRect(); };
const capturer = (el, id) => { try { el.setPointerCapture(id); } catch {} };

// ------------------------------------------------------------------ icônes
export function poserIcones(racine = document) {
  for (const i of racine.querySelectorAll('i[data-ico]')) if (!i.firstChild) i.innerHTML = ico(i.dataset.ico);
}
poserIcones(editeur);

// ================================================================== ouverture
export function ouvrir(meta, doc, surQuitter) {
  E.meta = meta; E.doc = doc; E.page = 0; E.calque = 1e9; // calque du dessus E.hist = []; E.refaire = []; E.sale = false; E.sortie = false;
  E.quitter = surQuitter; E.calqueOpts = false;
  E.R = doc.genre === 'notes' ? 1.6 : Math.min(1, 2900 / Math.max(doc.w, doc.h));
  const recents = (reglages.recentsOutils ||= {})[doc.genre] || [];
  E.dernierPinceau = recents.find(disponible) || (doc.genre === 'notes' ? 'stylo' : 'pinceau');
  E.outil = E.dernierPinceau;
  $('#e-titre').textContent = meta.titre;
  const toile = doc.genre === 'notes' ? 'page' : 'toile';
  editeur.querySelector('.lib-page').textContent = `Ajouter une ${toile}`;
  editeur.querySelector('.lib-page-s').textContent = `Supprimer cette ${toile}`;
  editeur.querySelector('.act-l.papier').classList.toggle('cache', doc.genre !== 'notes');
  editeur.querySelectorAll('.pc-seul').forEach(b => b.classList.toggle('cache', stock.AUTONOME));
  $('#m-papier').value = doc.papier || 'seyes';
  $('#m-fond').value = doc.fond || '#ffffff';
  appliquerPrefs();
  fermerPanneaux(); finSelection(false); editeur.classList.remove('zen');
  montrer('editeur');
  majZone();
  montrerPage(0);
  choisirOutil(E.outil);
  ajuster(false);
  etat('');
}

function libererCanvas() {
  if (!E.cv) return;
  for (const c of [E.cv.fond, E.cv.live, E.cv.tmp, ...E.cv.calques]) if (c) { c.width = c.height = 0; c.remove(); }
  E.cv = null;
}
function nouveauCanvas() {
  const c = document.createElement('canvas');
  c.width = Math.round(E.doc.w * E.R); c.height = Math.round(E.doc.h * E.R);
  return c;
}

function montrerPage(i) {
  finSelection(false);
  libererCanvas();
  E.page = Math.max(0, Math.min(i, E.doc.pages.length - 1));
  const page = E.doc.pages[E.page];
  E.calque = Math.max(0, Math.min(E.calque, page.calques.length - 1));
  pageEl.style.width = E.doc.w + 'px'; pageEl.style.height = E.doc.h + 'px';
  pageEl.style.background = E.doc.fond || '#fff';
  pageEl.innerHTML = '';
  E.cv = { fond: null, calques: [], live: nouveauCanvas(), tmp: nouveauCanvas() };
  if (E.doc.genre === 'notes') {
    E.cv.fond = nouveauCanvas();
    dessinerPapier(E.cv.fond.getContext('2d'), E.doc, E.R);
    pageEl.append(E.cv.fond);
  }
  for (const c of page.calques) {
    const cv = nouveauCanvas();
    rendreCalque(cv.getContext('2d'), E.cv.tmp, c, E.R);
    appliquerStyleCalque(cv, c);
    E.cv.calques.push(cv); pageEl.append(cv);
  }
  placerLive();
  $('#p-num').textContent = `${E.page + 1} / ${E.doc.pages.length}`;
  $('#p-prec').disabled = E.page === 0;
  $('#p-suiv').disabled = E.page === E.doc.pages.length - 1;
  majHist(); majCalques();
}

function appliquerStyleCalque(cv, c) {
  cv.style.opacity = c.opac; cv.style.display = c.visible ? '' : 'none';
  cv.style.mixBlendMode = c.fusion || 'normal';
}
// Modes de fusion des calques (mêmes noms en CSS et pour le canvas : l'export rend pareil que l'écran).
export const FUSIONS = [['normal', 'Normal'], ['multiply', 'Produit'], ['screen', 'Superposition'],
  ['overlay', 'Incrustation'], ['soft-light', 'Lumière douce'], ['darken', 'Obscurcir'], ['lighten', 'Éclaircir'],
  ['color-burn', 'Densité couleur +'], ['color-dodge', 'Densité couleur −'], ['hue', 'Teinte'], ['color', 'Couleur'], ['luminosity', 'Luminosité']];
const nomFusion = f => (FUSIONS.find(x => x[0] === (f || 'normal')) || FUSIONS[0])[1];
const compo = f => !f || f === 'normal' ? 'source-over' : f;
function placerLive() { E.cv.calques[E.calque]?.after(E.cv.live); }
const calqueActif = () => E.doc.pages[E.page].calques[E.calque];
const pageActive = () => E.doc.pages[E.page];

// ================================================================== vue (déplacer, zoomer, tourner)
function appliquerVue() {
  const v = E.vue;
  pageEl.style.transform = `translate(${v.x}px,${v.y}px) rotate(${v.r}rad) scale(${v.s})`;
  if (S.sel || S.trace) dessinerLasso();
}
/** Point de l'écran (coordonnées client) → point de la page. */
function ecranVersPage(cx, cy, v = E.vue) {
  const dx = cx - zone.left - v.x, dy = cy - zone.top - v.y, c = Math.cos(-v.r), s = Math.sin(-v.r);
  return [(dx * c - dy * s) / v.s, (dx * s + dy * c) / v.s];
}
/** Point de la page → point dans la scène. */
function pageVersScene(px, py, v = E.vue) {
  const c = Math.cos(v.r), s = Math.sin(v.r);
  return [(px * c - py * s) * v.s + v.x, (px * s + py * c) * v.s + v.y];
}
const versPage = e => ecranVersPage(e.clientX, e.clientY);

function borner() {
  const v = E.vue, sw = zone.width, sh = zone.height, m = 90;
  const coins = [[0, 0], [E.doc.w, 0], [0, E.doc.h], [E.doc.w, E.doc.h]].map(([x, y]) => pageVersScene(x, y));
  const xs = coins.map(c => c[0]), ys = coins.map(c => c[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  if (maxX < m) v.x += m - maxX; if (minX > sw - m) v.x -= minX - (sw - m);
  if (maxY < m) v.y += m - maxY; if (minY > sh - m) v.y -= minY - (sh - m);
}
function animerVue(cible) {
  pageEl.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
  E.vue = cible; appliquerVue();
  setTimeout(() => { pageEl.style.transition = ''; if (S.sel) dessinerLasso(); }, 300);
  majBadge(false);
}
export function ajuster(anime = true) {
  majZone();
  const haut = $('#e-barre').getBoundingClientRect().bottom - zone.top + 12, bas = 66, cote = 80;
  const sw = zone.width, sh = zone.height - haut - bas, d = E.doc;
  const s = d.genre === 'notes' ? Math.min((sw - 2 * cote) / d.w, 1.3) : Math.min((sw - 2 * cote) / d.w, (sh - 10) / d.h);
  const cible = { s, r: 0, x: (sw - d.w * s) / 2, y: haut + (d.genre === 'notes' ? 0 : (sh - d.h * s) / 2) };
  if (anime) animerVue(cible); else { E.vue = cible; appliquerVue(); majBadge(false); }
}
/** Remet la page droite sans bouger ce qui est au centre de l'écran. */
function redresser() {
  const [px, py] = ecranVersPage(zone.left + zone.width / 2, zone.top + zone.height / 2);
  const v = { ...E.vue, r: 0 };
  v.x = zone.width / 2 - px * v.s; v.y = zone.height / 2 - py * v.s;
  animerVue(v);
}
window.addEventListener('resize', () => { if (E.doc && !editeur.classList.contains('cache')) { majZone(); ajuster(false); } });

// Badge zoom / angle : pendant un geste, et tant que la page est tournée (le toucher la redresse).
let badgeT;
function majBadge(geste) {
  const b = $('#e-vue'), deg = Math.round(E.vue.r * 180 / Math.PI);
  const tourne = Math.abs(deg) % 360 !== 0;
  clearTimeout(badgeT);
  if (geste) { b.textContent = `${Math.round(E.vue.s * 100)} %${tourne ? ` · ${deg}°` : ''}`; b.classList.remove('cache'); }
  if (!geste) badgeT = setTimeout(() => {
    if (tourne) { b.innerHTML = `${ico('rotation', 'mini')} ${deg}° · redresser`; b.classList.remove('cache'); }
    else b.classList.add('cache');
  }, geste === false ? 0 : 900);
}
$('#e-vue').onclick = () => redresser();

// ================================================================== tracé
let T = null;      // trait en cours
let P = null;      // pipette en cours : { id }
const S = { sel: null, trace: null, drag: null }; // lasso

function debutTrait(e) {
  if (E.modifTenu || E.outil === 'pipette') { E.modifUtilise = true; return debutPipette(e); }
  if (E.outil === 'lasso') return debutLasso(e);
  const o = OUTILS[E.outil];
  if (o.remplir) return remplirIci(...versPage(e));
  if (o.gomme && reglages.gommeMode === 'traits') {
    const c = calqueActif();
    T = { dernier: { id: e.pointerId, x: e.clientX, y: e.clientY }, gommeTraits: true, id: e.pointerId, doigt: e.pointerType === 'touch', calque: c, avant: c.traits.slice() };
    capturer(scene, e.pointerId);
    return gommerTraits(e);
  }
  const t = { o: E.outil, c: o.gomme ? '#000' : couleurOutil(), s: taille(), a: o.gomme ? 1 : opacite(), pts: [] };
  const live = E.cv.live;
  live.style.opacity = t.a; live.style.mixBlendMode = o.multiply ? 'multiply' : 'normal';
  const ctx = o.gomme ? E.cv.calques[E.calque].getContext('2d') : live.getContext('2d');
  if (o.gomme) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; }
  T = { dernier: { id: e.pointerId, x: e.clientX, y: e.clientY }, t, id: e.pointerId, doigt: e.pointerType === 'touch', fait: 0, ctx, lx: null, ly: null, forme: null, ancre: null, minuterie: null };
  capturer(scene, e.pointerId);
  ajouterPoints(e);
}

function ajouterPoints(e) {
  T.dernier = { id: e.pointerId, x: e.clientX, y: e.clientY };
  if (T.gommeTraits) return gommerTraits(e);
  const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  const k = reglages.lissage, p = T.t.pts;
  for (const ev of evs) {
    let [x, y] = versPage(ev);
    const pr = ev.pointerType === 'pen' ? pression(ev.pressure || 0) : 0.6;
    if (T.lx !== null && k > 0) { x = T.lx + (x - T.lx) * (1 - k); y = T.ly + (y - T.ly) * (1 - k); }
    T.lx = x; T.ly = y;
    if (T.forme) continue; // forme reconnue : on suit seulement la position (plus bas)
    const n = p.length;
    if (n && Math.hypot(x - p[n - 3], y - p[n - 2]) < 0.5) { p[n - 1] = Math.max(p[n - 1], r2(pr)); continue; }
    p.push(r1(x), r1(y), r2(pr));
  }
  if (T.forme) { // garder le stylet posé et bouger : la forme suit (taille, extrémité)
    const [x, y] = versPage(e);
    if (!T.formeSuit && Math.hypot(x - T.formeA[0], y - T.formeA[1]) * E.vue.s < 10) return;
    T.formeSuit = true;
    T.t.pts = remettreAEchelle(T.forme, x, y).map((v, i) => i % 3 === 2 ? v : r1(v));
    redessinerLive(); return;
  }
  const n = p.length / 3;
  dessinerMorceaux(T.ctx, T.t, E.R, T.fait, n - 1, false);
  T.fait = Math.max(T.fait, n - 1);
  surveillerForme();
}
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

// Rester immobile ~0,5 s en fin de trait : si c'est une ligne, un cercle, une ellipse, un rectangle…
// le trait devient la forme parfaite. Sinon (écriture, gribouillis) rien ne change.
function surveillerForme() {
  const p = T.t.pts, n = p.length;
  if (OUTILS[T.t.o].gomme || n < 15 || reglages.formes === false) return;
  const x = p[n - 3], y = p[n - 2];
  if (T.ancre && Math.hypot(x - T.ancre[0], y - T.ancre[1]) < 3 / E.vue.s) return;
  T.ancre = [x, y];
  clearTimeout(T.minuterie);
  T.minuterie = setTimeout(() => {
    if (!T || T.forme || T.gommeTraits) return;
    const q = T.t.pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < q.length; i += 3) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
    if (E.doc.genre === 'notes' && Math.hypot(x1 - x0, y1 - y0) < 90) return; // une lettre, pas une forme
    const f = reconnaitre(q);
    if (!f) return;
    T.forme = f; T.t.f = 1; T.formeA = [T.lx, T.ly]; // f : pas d'effilage sur une forme
    T.t.pts = f.pts.map((v, i) => i % 3 === 2 ? v : r1(v));
    navigator.vibrate?.(8);
    redessinerLive();
  }, 520);
}

function redessinerLive() {
  const ctx = E.cv.live.getContext('2d');
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (OUTILS[T.t.o].gomme) { rerendre(calqueActif()); T.ctx.save(); T.ctx.globalCompositeOperation = 'destination-out'; dessinerMorceaux(T.ctx, T.t, E.R, 0, 1e9, true); T.ctx.restore(); return; }
  dessinerMorceaux(ctx, T.t, E.R, 0, 1e9, true);
}

function finTrait() {
  if (!T) return;
  clearTimeout(T.minuterie);
  if (T.gommeTraits) {
    const { calque, avant } = T; T = null;
    if (calque.traits.length !== avant.length) historique({ type: 'traits', page: pageActive(), calque, avant, apres: calque.traits.slice() });
    return;
  }
  const t = T.t, o = OUTILS[t.o];
  if (!T.forme) dessinerMorceaux(T.ctx, t, E.R, T.fait, 1e9, true);
  if (o.gomme) T.ctx.restore();
  else {
    const lctx = E.cv.live.getContext('2d');
    composer(E.cv.calques[E.calque].getContext('2d'), E.cv.tmp.getContext('2d'), t, E.R, calqueActif().verrou);
    lctx.clearRect(0, 0, lctx.canvas.width, lctx.canvas.height);
  }
  T = null;
  if (!t.pts.length) return;
  const c = calqueActif();
  c.traits.push(t);
  historique({ type: 'ajout', page: pageActive(), calque: c, trait: t });
}

function annulerTraitEnCours() {
  if (!T) return;
  clearTimeout(T.minuterie);
  if (T.gommeTraits) { T.calque.traits = T.avant; aRendre(T.calque); T = null; return; }
  if (OUTILS[T.t.o].gomme) { T.ctx.restore(); rerendre(calqueActif()); }
  const l = E.cv.live.getContext('2d'); l.clearRect(0, 0, l.canvas.width, l.canvas.height);
  T = null;
}

// Gomme « traits entiers » : chaque trait touché disparaît d'un coup.
function gommerTraits(e) {
  const [x, y] = versPage(e), c = T.calque, r = taille() / 2;
  const reste = c.traits.filter(t => !touche(t, x, y, r));
  if (reste.length !== c.traits.length) { c.traits = reste; aRendre(c); }
}
function touche(t, x, y, r) {
  const p = t.pts, R = r + (t.s || 0) / 2;
  if (t.o === 'remplir') return false;
  for (let i = 0; i < p.length; i += 3) {
    if (i + 3 < p.length) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 3], by = p[i + 4], dx = bx - ax, dy = by - ay;
      const L = dx * dx + dy * dy, k = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
      if (Math.hypot(ax + dx * k - x, ay + dy * k - y) < R) return true;
    } else if (Math.hypot(p[i] - x, p[i + 1] - y) < R) return true;
  }
  return false;
}

// Pot de peinture (outil, ou couleur glissée sur la toile) : un « trait » d'un seul point, annulable.
function remplirIci(x, y, couleur = couleurOutil()) {
  if (x < 0 || y < 0 || x >= E.doc.w || y >= E.doc.h) return;
  const t = { o: 'remplir', c: couleur, s: 0, a: E.outil === 'remplir' ? opacite() : 1, pts: [r1(x), r1(y), 0] };
  const c = calqueActif();
  composer(E.cv.calques[E.calque].getContext('2d'), null, t, E.R, c.verrou);
  c.traits.push(t);
  historique({ type: 'ajout', page: pageActive(), calque: c, trait: t });
}

// ================================================================== historique (par page)
// Annuler ne touche que la page affichée : on ne saute jamais d'une page à l'autre, et le rendu
// est regroupé à la prochaine image, donc taper vite sur Annuler reste fluide.
function historique(h) {
  E.hist.push(h); if (E.hist.length > 400) E.hist.shift();
  E.refaire = E.refaire.filter(x => x.page !== h.page);
  modifie();
}
const aRendreSet = new Set(); let rafRendu = 0, pageARefaire = false;
function aRendre(c) {
  if (c) aRendreSet.add(c); else pageARefaire = true;
  if (rafRendu) return;
  rafRendu = requestAnimationFrame(() => {
    rafRendu = 0;
    if (!E.doc) { aRendreSet.clear(); pageARefaire = false; return; }
    if (pageARefaire) { pageARefaire = false; aRendreSet.clear(); const vue = E.vue; montrerPage(E.page); E.vue = vue; appliquerVue(); }
    else { for (const c of aRendreSet) rerendre(c); aRendreSet.clear(); }
    if (S.sel) dessinerLasso();
  });
}
function rerendre(calque) {
  const i = pageActive().calques.indexOf(calque);
  if (i >= 0 && E.cv) rendreCalque(E.cv.calques[i].getContext('2d'), E.cv.tmp, calque, E.R);
}
function cliche() { // état des calques de la page (mêmes objets : l'historique des traits reste valable)
  return { ordre: pageActive().calques.slice(), props: pageActive().calques.map(c =>
    ({ c, traits: c.traits.slice(), opac: c.opac, visible: c.visible, fusion: c.fusion, verrou: c.verrou, nom: c.nom })), calque: E.calque };
}
function restaurer(page, k) {
  page.calques = k.ordre.slice();
  for (const p of k.props) Object.assign(p.c, { traits: p.traits.slice(), opac: p.opac, visible: p.visible, fusion: p.fusion, verrou: p.verrou, nom: p.nom });
  E.calque = Math.min(k.calque, page.calques.length - 1);
}
function appliquer(h, sens) { // sens : 'avant' (annuler) ou 'apres' (rétablir)
  const av = sens === 'avant';
  if (h.type === 'ajout') {
    if (av) h.calque.traits.splice(h.calque.traits.lastIndexOf(h.trait), 1); else h.calque.traits.push(h.trait);
    aRendre(h.calque);
  } else if (h.type === 'traits') { h.calque.traits = (av ? h.avant : h.apres).slice(); aRendre(h.calque); }
  else if (h.type === 'transfo') { h.traits.forEach((t, i) => { t.pts = (av ? h.avant : h.apres)[i].slice(); if (h.sAvant) t.s = (av ? h.sAvant : h.sApres)[i]; }); aRendre(h.calque); }
  else if (h.type === 'couleur') { h.traits.forEach((t, i) => { t.c = (av ? h.avant : h.apres)[i]; }); aRendre(h.calque); }
  else if (h.type === 'calques') { restaurer(h.page, av ? h.avant : h.apres); aRendre(null); }
}
function annuler() {
  if (T || P) return;
  if (S.sel) finSelection(true);
  const pg = pageActive(), i = E.hist.findLastIndex(h => h.page === pg);
  if (i < 0) return majHist();
  const [h] = E.hist.splice(i, 1);
  appliquer(h, 'avant'); E.refaire.push(h); modifie(false);
}
function refaire() {
  if (T || P) return;
  if (S.sel) finSelection(true);
  const pg = pageActive(), i = E.refaire.findLastIndex(h => h.page === pg);
  if (i < 0) return majHist();
  const [h] = E.refaire.splice(i, 1);
  appliquer(h, 'apres'); E.hist.push(h); modifie(false);
}
function majHist() {
  if (!E.doc) return;
  const pg = pageActive();
  $('#e-annuler').disabled = !E.hist.some(h => h.page === pg);
  $('#e-refaire').disabled = !E.refaire.some(h => h.page === pg);
}
// Les boutons répondent au « pointerdown » (pas d'attente du clic, pas de double-tap zoom de Safari).
for (const [id, f] of [['#e-annuler', annuler], ['#e-refaire', refaire]]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => { e.preventDefault(); f(); });
  b.addEventListener('click', e => e.preventDefault());
}

// ================================================================== pipette (loupe)
function echantillon(x, y) {
  const X = Math.floor(x * E.R), Y = Math.floor(y * E.R);
  if (X < 0 || Y < 0 || x >= E.doc.w || y >= E.doc.h) return null;
  const hex = E.doc.fond || '#ffffff';
  let c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const couches = [...(E.cv.fond ? [[E.cv.fond, 1]] : []),
    ...pageActive().calques.map((cq, i) => cq.visible ? [E.cv.calques[i], cq.opac] : null).filter(Boolean)];
  for (const [cv, op] of couches) {
    const d = cv.getContext('2d').getImageData(X, Y, 1, 1).data, a = d[3] / 255 * op;
    c = c.map((v, i) => v * (1 - a) + d[i] * a);
  }
  return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function debutPipette(e) {
  P = { id: e.pointerId, c: null };
  capturer(scene, e.pointerId);
  bougerPipette(e);
}
let pipetteRaf = 0;
function bougerPipette(e) {
  const l = $('#e-loupe');
  l.classList.remove('cache');
  l.style.left = e.clientX + 'px'; l.style.top = Math.max(110, e.clientY - 70) + 'px';
  const pos = versPage(e);
  cancelAnimationFrame(pipetteRaf);
  pipetteRaf = requestAnimationFrame(() => { if (!P || !E.doc) return; const c = echantillon(...pos); if (c) { P.c = c; l.style.borderColor = c; } });
}
function bougerPipetteDirect(e) {
  const c = echantillon(...versPage(e)), l = $('#e-loupe');
  l.classList.remove('cache');
  l.style.left = e.clientX + 'px'; l.style.top = (e.clientY - 70) + 'px';
  if (c) { P.c = c; l.style.borderColor = c; }
}
function finPipette(e) {
  $('#e-loupe').classList.add('cache');
  cancelAnimationFrame(pipetteRaf);
  if (P && e && E.doc) { const c = echantillon(...versPage(e)); if (c) P.c = c; }
  const c = P?.c; P = null;
  if (!E.doc) return;
  if (c) choisirCouleur(c);
  if (E.outil === 'pipette') choisirOutil(E.precedent);
}

// ================================================================== lasso (sélection et déplacement de traits)
const NS = 'http://www.w3.org/2000/svg';
function debutLasso(e) {
  const [x, y] = versPage(e);
  if (S.sel) {
    const b = S.sel.boite, [cx, cy] = pageVersScene(b[2], b[3]);
    const ex = e.clientX - zone.left, ey = e.clientY - zone.top;
    const coin = Math.hypot(ex - cx, ey - cy) < 28;
    const dedans = x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
    if (coin || dedans) {
      S.drag = { id: e.pointerId, x0: x, y0: y, coin, avant: S.sel.traits.map(t => t.pts.slice()), s0: S.sel.traits.map(t => t.s), boite0: b.slice() };
      capturer(scene, e.pointerId);
      return;
    }
    finSelection(true);
  }
  S.trace = { id: e.pointerId, pts: [x, y] };
  capturer(scene, e.pointerId);
  dessinerLasso();
}
function bougerLasso(e) {
  const [x, y] = versPage(e);
  if (S.trace) { S.trace.pts.push(x, y); dessinerLasso(); return; }
  const d = S.drag; if (!d) return;
  const b = d.boite0;
  if (d.coin) { // agrandir / réduire depuis le coin, ancré au coin opposé
    const k = Math.max(0.05, Math.hypot(x - b[0], y - b[1]) / Math.hypot(b[2] - b[0], b[3] - b[1]));
    S.sel.traits.forEach((t, i) => { const a = d.avant[i]; t.pts = a.map((v, j) => j % 3 === 2 ? v : j % 3 === 0 ? r1(b[0] + (v - b[0]) * k) : r1(b[1] + (v - b[1]) * k)); t.s = Math.max(0.5, r1(d.s0[i] * k)); });
    S.sel.boite = [b[0], b[1], b[0] + (b[2] - b[0]) * k, b[1] + (b[3] - b[1]) * k];
    d.k = k;
  } else {
    const dx = x - d.x0, dy = y - d.y0;
    S.sel.traits.forEach((t, i) => { t.pts = d.avant[i].map((v, j) => j % 3 === 0 ? r1(v + dx) : j % 3 === 1 ? r1(v + dy) : v); });
    S.sel.boite = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy];
  }
  aRendre(S.sel.calque);
}
function finLasso() {
  if (S.trace) {
    const poly = S.trace.pts; S.trace = null;
    const c = calqueActif();
    const pris = poly.length >= 6 ? c.traits.filter(t => dansPolygone(t, poly)) : [];
    if (!pris.length) { dessinerLasso(); return; }
    S.sel = { calque: c, traits: pris, boite: boiteDe(pris) };
    $('#lasso-n').textContent = `${pris.length} élément${pris.length > 1 ? 's' : ''}`;
    $('#lasso-barre').classList.remove('cache');
    dessinerLasso(); return;
  }
  const d = S.drag; S.drag = null;
  if (!d) return;
  const bouge = S.sel.traits.some((t, i) => t.pts.some((v, j) => v !== d.avant[i][j]));
  if (!bouge) return; // simple tap dans la sélection
  historique({ type: 'transfo', page: pageActive(), calque: S.sel.calque, traits: S.sel.traits.slice(),
    avant: d.avant, apres: S.sel.traits.map(t => t.pts.slice()), sAvant: d.s0, sApres: S.sel.traits.map(t => t.s) });
}
function dansPolygone(t, poly) {
  const p = t.pts; let dedans = 0, n = 0;
  for (let i = 0; i < p.length; i += 3 * Math.max(1, Math.floor(p.length / 3 / 40))) {
    n++; let c = false;
    for (let a = 0, b = poly.length - 2; a < poly.length; b = a, a += 2) {
      const xa = poly[a], ya = poly[a + 1], xb = poly[b], yb = poly[b + 1];
      if ((ya > p[i + 1]) !== (yb > p[i + 1]) && p[i] < (xb - xa) * (p[i + 1] - ya) / (yb - ya) + xa) c = !c;
    }
    if (c) dedans++;
  }
  return n && dedans / n >= 0.6;
}
function boiteDe(traits) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const t of traits) for (let i = 0; i < t.pts.length; i += 3) {
    x0 = Math.min(x0, t.pts[i]); x1 = Math.max(x1, t.pts[i]); y0 = Math.min(y0, t.pts[i + 1]); y1 = Math.max(y1, t.pts[i + 1]);
  }
  const m = 8; return [x0 - m, y0 - m, x1 + m, y1 + m];
}
function dessinerLasso() {
  const z = $('#e-lasso');
  if (!S.trace && !S.sel) { z.classList.add('cache'); z.innerHTML = ''; return; }
  z.classList.remove('cache');
  const svg = document.createElementNS(NS, 'svg');
  const versPts = arr => { const o = []; for (let i = 0; i < arr.length; i += 2) o.push(pageVersScene(arr[i], arr[i + 1]).join(',')); return o.join(' '); };
  if (S.trace) {
    const pl = document.createElementNS(NS, 'polygon');
    pl.setAttribute('points', versPts(S.trace.pts)); pl.setAttribute('class', 'lasso-trace'); svg.append(pl);
  }
  if (S.sel) {
    const [a, b, c, d] = S.sel.boite;
    const pg = document.createElementNS(NS, 'polygon');
    pg.setAttribute('points', versPts([a, b, c, b, c, d, a, d])); pg.setAttribute('class', 'lasso-boite'); svg.append(pg);
    const [cx, cy] = pageVersScene(c, d), k = document.createElementNS(NS, 'circle');
    k.setAttribute('cx', cx); k.setAttribute('cy', cy); k.setAttribute('r', 9); k.setAttribute('class', 'lasso-coin'); svg.append(k);
  }
  z.replaceChildren(svg);
}
function finSelection(rendu) {
  S.sel = null; S.drag = null; S.trace = null;
  $('#lasso-barre').classList.add('cache');
  dessinerLasso();
}
$('#lasso-barre').addEventListener('click', e => {
  const act = e.target.closest('[data-l]')?.dataset.l; if (!act || !S.sel) return;
  const { calque, traits } = S.sel;
  if (act === 'ok') return finSelection(true);
  if (act === 'supprimer') {
    const avant = calque.traits.slice();
    calque.traits = calque.traits.filter(t => !traits.includes(t));
    historique({ type: 'traits', page: pageActive(), calque, avant, apres: calque.traits.slice() });
    aRendre(calque); finSelection(true);
  }
  if (act === 'dupliquer') {
    const avant = calque.traits.slice();
    const copies = traits.map(t => ({ ...t, pts: t.pts.map((v, j) => j % 3 === 2 ? v : r1(v + 24)) }));
    calque.traits.push(...copies);
    historique({ type: 'traits', page: pageActive(), calque, avant, apres: calque.traits.slice() });
    S.sel = { calque, traits: copies, boite: boiteDe(copies) }; aRendre(calque);
  }
  if (act === 'couleur') {
    const c = couleurOutil(), avant = traits.map(t => t.c);
    traits.forEach(t => { if (!OUTILS[t.o]?.gomme) t.c = c; });
    historique({ type: 'couleur', page: pageActive(), calque, traits: traits.slice(), avant, apres: traits.map(t => t.c) });
    aRendre(calque); toast('Recoloré avec la couleur actuelle', 1400);
  }
});

// ================================================================== gestes
const doigts = new Map();
let geste = null; // { vue0, c0, t0, max, bouge, ignore, rot }

function mesure() {
  const l = [...doigts.values()];
  const cx = l.reduce((s, p) => s + p.x, 0) / l.length, cy = l.reduce((s, p) => s + p.y, 0) / l.length;
  const d = l.length > 1 ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) : 0;
  const a = l.length > 1 ? Math.atan2(l[1].y - l[0].y, l[1].x - l[0].x) : 0;
  return { cx, cy, d, a };
}
function debutGeste() {
  const c = mesure();
  geste = { ...(geste || { t0: performance.now(), max: 0, bouge: 0, vueDepart: { ...E.vue } }),
    vue0: { ...E.vue }, c0: c, p0: ecranVersPage(c.cx, c.cy), rot: geste?.rot || false, decal: 0 };
  geste.max = Math.max(geste.max, doigts.size);
  clearTimeout(geste.appui);
  if (doigts.size === 1 && !geste.bouge) { // doigt maintenu immobile : pipette
    const [id, pt] = [...doigts][0];
    geste.appui = setTimeout(() => {
      if (!geste || doigts.size !== 1 || geste.bouge > 10) return;
      geste.ignore = true; P = { id, c: null };
      bougerPipette({ clientX: pt.x, clientY: pt.y, ...doigts.get(id) && { clientX: doigts.get(id).x, clientY: doigts.get(id).y } });
    }, 450);
  }
}
const ANGLE_MORT = 10 * Math.PI / 180, AIMANT = 5 * Math.PI / 180;
function majGeste() {
  const c = mesure(), g = geste, v0 = g.vue0;
  let da = 0;
  if (doigts.size > 1 && reglages.rotation !== false) {
    da = c.a - g.c0.a; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (!g.rot && Math.abs(da) > ANGLE_MORT) { g.rot = true; g.decal = Math.sign(da) * ANGLE_MORT; } // pas de saut au démarrage
    da = g.rot ? da - (g.decal || 0) : 0;
  }
  g.bouge = Math.max(g.bouge, Math.hypot(c.cx - g.c0.cx, c.cy - g.c0.cy), Math.abs(c.d - g.c0.d), Math.abs(da) * c.d / 2);
  let s = v0.s;
  if (doigts.size > 1 && g.c0.d > 0) s = Math.min(10, Math.max(0.06, v0.s * c.d / g.c0.d));
  let r = v0.r + da;
  const quart = Math.PI / 2, proche = Math.round(r / quart) * quart;
  if (g.rot && doigts.size > 1 && Math.abs(r - proche) < AIMANT) r = proche; // aimanté à 0°, 90°, 180°…
  const cos = Math.cos(r), sin = Math.sin(r), [px, py] = g.p0;
  E.vue = { s, r, x: c.cx - zone.left - (px * cos - py * sin) * s, y: c.cy - zone.top - (px * sin + py * cos) * s };
  borner(); appliquerVue();
  if (doigts.size > 1) majBadge(true);
}

function panneauOuvert() { return document.querySelector('#editeur .panneau:not(.cache)'); }

let dernierStylet = 0;
scene.addEventListener('pointerdown', e => {
  if (!E.doc) return;
  if (e.pointerType === 'pen') { dernierStylet = performance.now(); if (geste && P && doigts.has(P.id)) { $('#e-loupe').classList.add('cache'); P = null; } if (geste) clearTimeout(geste.appui); }
  majZone();
  if (panneauOuvert()) { fermerPanneaux(); if (e.pointerType !== 'touch') return; } // toucher la toile referme le panneau
  const doigt = e.pointerType === 'touch';
  if (T && T.doigt && doigt) { // 2e doigt : c'était un geste, pas un trait
    const p0 = T.dernier; annulerTraitEnCours();
    if (p0) { doigts.set(p0.id, { x: p0.x, y: p0.y }); debutGeste(); }
  }
  else if (T || P || S.drag || S.trace) return; // paume pendant l'écriture
  else if (!doigt || (reglages.doigt && !doigts.size && !geste)) {
    if (geste && !doigt) { E.vue = geste.vueDepart; appliquerVue(); clearTimeout(geste.appui); geste.ignore = true; } // paume posée avant le stylet
    e.preventDefault();
    debutTrait(e);
    return;
  }
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  debutGeste();
});
scene.addEventListener('pointermove', e => {
  if (e.pointerType === 'pen') dernierStylet = performance.now();
  if (T && e.pointerId === T.id) { e.preventDefault(); ajouterPoints(e); return; }
  if (P && e.pointerId === P.id) { if (doigts.has(e.pointerId)) doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); bougerPipette(e); return; }
  if ((S.trace || S.drag) && e.pointerId === (S.trace || S.drag).id) { bougerLasso(e); return; }
  if (!doigts.has(e.pointerId) || !geste || geste.ignore) return;
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  majGeste();
});
function finPointeur(e) {
  if (T && e.pointerId === T.id) { finTrait(); return; }
  if (P && e.pointerId === P.id) { doigts.delete(e.pointerId); if (geste) { clearTimeout(geste.appui); geste = doigts.size ? geste : null; } finPipette(e); return; }
  if ((S.trace || S.drag) && e.pointerId === (S.trace || S.drag).id) { finLasso(); return; }
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (geste) clearTimeout(geste.appui);
  if (doigts.size) { debutGeste(); return; }
  const g = geste; geste = null;
  E.vue.r = Math.atan2(Math.sin(E.vue.r), Math.cos(E.vue.r)); appliquerVue(); // évite un tour complet en redressant
  if (!g || g.ignore) return;
  const duree = performance.now() - g.t0, styletRecent = performance.now() - dernierStylet < 900;
  if (duree < 320 && g.bouge < 12 && !styletRecent) {
    if (g.max === 2) { annuler(); toast('Annulé', 700); }
    else if (g.max === 3) { refaire(); toast('Rétabli', 700); }
    else if (g.max >= 4) { fermerPanneaux(); editeur.classList.toggle('zen'); toast(editeur.classList.contains('zen') ? 'Plein écran — tap à 4 doigts pour revenir' : 'Interface affichée', 1400); }
  } else if (g.max >= 2 && duree < 380 && E.vue.s < g.vueDepart.s * 0.7) ajuster(); // pincement rapide : page entière
  majBadge(false);
}
scene.addEventListener('pointerup', finPointeur);
scene.addEventListener('pointercancel', finPointeur);
scene.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
editeur.addEventListener('gesturestart', e => e.preventDefault()); // pas de zoom de Safari sur l'interface
editeur.addEventListener('dblclick', e => e.preventDefault());
scene.addEventListener('wheel', e => { // souris / trackpad sur PC
  e.preventDefault(); majZone();
  const v = E.vue;
  if (e.ctrlKey) {
    const s = Math.min(10, Math.max(0.06, v.s * Math.exp(-e.deltaY * 0.01))), [px, py] = ecranVersPage(e.clientX, e.clientY);
    const c = Math.cos(v.r), si = Math.sin(v.r);
    E.vue = { ...v, s, x: e.clientX - zone.left - (px * c - py * si) * s, y: e.clientY - zone.top - (px * si + py * c) * s };
  } else { v.x -= e.deltaX; v.y -= e.deltaY; }
  borner(); appliquerVue();
}, { passive: false });
document.addEventListener('keydown', e => {
  if (editeur.classList.contains('cache') || e.target.matches('input,textarea,select')) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? refaire() : annuler(); }
  else if (mod && k === 'y') { e.preventDefault(); refaire(); }
  else if (mod && k === 's') { e.preventDefault(); sauver(); }
  else if (!mod && k === 'e') choisirOutil('gomme');
  else if (!mod && k === 'b') choisirOutil(E.dernierPinceau);
  else if (!mod && k === 'l') choisirOutil(E.outil === 'lasso' ? E.dernierPinceau : 'lasso');
  else if (!mod && k === 'i') choisirOutil('pipette');
  else if (!mod && (k === '[' || k === ']')) { reglerTaille(taille() * (k === ']' ? 1.15 : 1 / 1.15)); }
  else if (k === 'escape') { fermerPanneaux(); finSelection(true); }
});

// ================================================================== outils
const cleOutil = () => E.doc.genre + ':' + E.outil;
const taille = () => reglages.tailles[cleOutil()] ?? (OUTILS[E.outil]?.taille || 10) * (E.doc.genre === 'dessin' ? 1.6 : 1);
const opacite = () => reglages.opac[cleOutil()] ?? OUTILS[E.outil]?.a ?? 1;
function reglerTaille(v) { reglages.tailles[cleOutil()] = Math.round(Math.min(TMAX, Math.max(TMIN, v)) * 10) / 10; sauverReglages(); majGlissieres(); }

export function choisirOutil(k) {
  if (!OUTILS[k] && k !== 'lasso') k = 'stylo';
  if (k !== E.outil && E.outil === 'lasso') finSelection(true);
  if (k !== 'pipette') E.precedent = k;
  E.outil = k;
  if (estPinceau(k)) {
    E.dernierPinceau = k;
    const r = (reglages.recentsOutils ||= {})[E.doc.genre] || [];
    reglages.recentsOutils[E.doc.genre] = [k, ...r.filter(x => x !== k)].slice(0, 5);
    sauverReglages();
  }
  majBarre(); majGlissieres(); majCouleur();
  if (!$('#pan-pinceaux').classList.contains('cache')) majPinceaux();
}
function majBarre() {
  const k = E.outil, p = $('#e-pinceaux');
  p.classList.toggle('actif', estPinceau(k));
  p.innerHTML = ico(E.dernierPinceau); p.title = 'Pinceaux — ' + OUTILS[E.dernierPinceau].nom;
  $('#e-gomme').classList.toggle('actif', k === 'gomme');
  $('#e-outil-lasso').classList.toggle('actif', k === 'lasso');
  $('#e-modif').classList.toggle('actif', k === 'pipette' || E.modifTenu);
  const r = ((reglages.recentsOutils || {})[E.doc.genre] || []).filter(x => x !== E.dernierPinceau && disponible(x)).slice(0, 3);
  $('#e-rapides').replaceChildren(...r.map(x => {
    const b = el('button', { className: 'eb-btn', title: OUTILS[x].nom, innerHTML: ico(x) });
    b.onclick = () => choisirOutil(x); return b;
  }));
}
$('#e-pinceaux').onclick = () => {
  if (!estPinceau(E.outil)) { choisirOutil(E.dernierPinceau); return; }
  basculerPanneau('pan-pinceaux', $('#e-pinceaux'));
};
$('#e-gomme').onclick = () => {
  if (E.outil !== 'gomme') { choisirOutil('gomme'); return; }
  basculerPanneau('pan-gomme', $('#e-gomme'));
};
$('#e-outil-lasso').onclick = () => choisirOutil(E.outil === 'lasso' ? E.dernierPinceau : 'lasso');
$('#e-retour').onclick = quitter;
$('#e-titre').onclick = () => renommer();

// Panneau pinceaux : catégories + aperçu réel de chaque pinceau (dessiné par le moteur).
let catPinceaux = null;
function majPinceaux() {
  const cats = PINCEAUX_CATS.map(([id, nom, ic, l]) => [id, nom, ic, l.filter(disponible)]).filter(c => c[3].length);
  if (!cats.some(c => c[0] === catPinceaux)) catPinceaux = (cats.find(c => c[3].includes(E.dernierPinceau)) || cats[0])[0];
  $('#pb-cats').replaceChildren(...cats.map(([id, nom, ic]) => {
    const b = el('button', { className: 'pb-cat' + (id === catPinceaux ? ' on' : ''), innerHTML: ico(ic) + `<span>${nom}</span>` });
    b.onclick = () => { catPinceaux = id; majPinceaux(); }; return b;
  }));
  const liste = cats.find(c => c[0] === catPinceaux)[3];
  $('#pb-liste').replaceChildren(...liste.map(k => {
    const cv = el('canvas', { width: 520, height: 88 });
    const b = el('button', { className: 'pb-br' + (k === E.outil ? ' on' : '') },
      el('span', { className: 'nom', innerHTML: ico(k) + OUTILS[k].nom }), cv);
    apercuPinceau(cv, k);
    b.onclick = () => { choisirOutil(k); majPinceaux(); }; return b;
  }));
  const l = Math.round(reglages.lissage * 100); $('#t-lisse').value = l; $('#t-lisse-v').textContent = l + ' %';
}
function apercuPinceau(cv, k) {
  const ctx = cv.getContext('2d'), o = OUTILS[k];
  if (o.remplir) {
    ctx.fillStyle = '#f4f5f7'; ctx.beginPath(); ctx.roundRect(150, 14, 220, 60, 14); ctx.fill(); return;
  }
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const f = i / 60;
    pts.push(30 + f * 460, 44 + Math.sin(f * Math.PI * 2) * 20, Math.sin(f * Math.PI) * 0.85 + 0.1);
  }
  const s = Math.min(o.forme ? 34 : 22, Math.max(5, (o.taille || 6) * 1.8));
  dessinerMorceaux(ctx, { o: k, c: '#f4f5f7', s, a: 1, pts }, 1, 0, 1e9, true);
}
$('#t-lisse').oninput = e => { reglages.lissage = e.target.value / 100; sauverReglages(); $('#t-lisse-v').textContent = e.target.value + ' %'; };

// Panneau gomme : pixels ou traits entiers.
function majGomme() {
  const m = reglages.gommeMode || 'pixels';
  for (const b of $('#gomme-mode').children) b.classList.toggle('on', b.dataset.v === m);
}
$('#gomme-mode').onclick = e => { const v = e.target.dataset.v; if (v) { reglages.gommeMode = v; sauverReglages(); majGomme(); } };

// ================================================================== barre latérale : taille et opacité
const TMIN = 0.5, TMAX = 200;
const versF = v => Math.log(v / TMIN) / Math.log(TMAX / TMIN), deF = f => TMIN * Math.pow(TMAX / TMIN, f);
function majGlissieres() {
  if (!E.doc) return;
  const sansOpac = ['gomme', 'lasso', 'pipette'].includes(E.outil), sansTaille = ['lasso', 'pipette', 'remplir'].includes(E.outil);
  poserGlissiere('#g-taille', sansTaille ? 0 : versF(taille()), sansTaille);
  poserGlissiere('#g-opac', sansOpac ? 1 : (opacite() - 0.05) / 0.95, sansOpac);
}
function poserGlissiere(sel, f, off) {
  const g = $(sel); f = Math.max(0, Math.min(1, f));
  g.querySelector('.ec-rempli').style.height = (f * 100) + '%';
  g.querySelector('.ec-poignee').style.bottom = `calc(${f * 100}% * (1 - 14px / 100%))`;
  g.querySelector('.ec-poignee').style.bottom = (7 + f * (g.clientHeight - 14)) + 'px';
  g.style.opacity = off ? .35 : 1;
}
function glissiere(sel, appliquerF, texte) {
  const g = $(sel);
  const depuis = e => { const r = g.getBoundingClientRect(); return 1 - Math.max(0, Math.min(1, (e.clientY - r.top - 7) / (r.height - 14))); };
  g.addEventListener('pointerdown', e => {
    e.preventDefault(); capturer(g, e.pointerId); fermerPanneaux();
    const maj = ev => { appliquerF(depuis(ev)); majGlissieres(); montrerBulle(g, texte()); };
    maj(e);
    g.onpointermove = maj;
    g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = g.onpointercancel = null; $('#e-bulle').classList.add('cache'); };
  });
}
glissiere('#g-taille', f => { reglages.tailles[cleOutil()] = Math.round(deF(f) * 10) / 10; sauverReglages(); },
  () => ({ taille: taille(), texte: taille() < 10 ? taille().toFixed(1) : Math.round(taille()) }));
glissiere('#g-opac', f => { reglages.opac[cleOutil()] = Math.round((0.05 + f * 0.95) * 100) / 100; sauverReglages(); },
  () => ({ opac: opacite(), texte: Math.round(opacite() * 100) + ' %' }));
function montrerBulle(g, { taille: t, opac, texte }) {
  const b = $('#e-bulle'), r = g.getBoundingClientRect(), pt = b.querySelector('.bulle-pt');
  const d = t !== undefined ? Math.max(2, Math.min(120, t * E.vue.s)) : 34;
  pt.style.width = pt.style.height = d + 'px';
  pt.style.background = OUTILS[E.outil]?.gomme ? 'transparent' : couleurOutil();
  pt.style.boxShadow = OUTILS[E.outil]?.gomme ? 'inset 0 0 0 2px #f4f5f7' : '0 0 0 1.5px rgba(255,255,255,.55)'; // visible même en couleur sombre
  pt.style.opacity = opac ?? opacite();
  b.querySelector('span').textContent = texte;
  b.classList.remove('cache');
  const droite = editeur.classList.contains('cote-droite');
  b.style.left = droite ? '' : (r.right + 14) + 'px'; b.style.right = droite ? (innerWidth - r.left + 14) + 'px' : '';
  b.style.top = Math.max(70, r.top + r.height / 2 - b.offsetHeight / 2) + 'px';
}

// Carré « modificateur » : toucher = pipette ; maintenir + toucher la toile avec le Pencil = pipette.
const modif = $('#e-modif');
modif.addEventListener('pointerdown', e => {
  e.preventDefault(); E.modifTenu = true; E.modifUtilise = false; E.modifT = performance.now(); majBarre();
  capturer(modif, e.pointerId);
});
modif.addEventListener('pointerup', () => {
  E.modifTenu = false;
  if (!E.modifUtilise && performance.now() - E.modifT < 400) choisirOutil(E.outil === 'pipette' ? E.precedent : 'pipette');
  majBarre();
});
modif.addEventListener('pointercancel', () => { E.modifTenu = false; majBarre(); });

// ================================================================== couleurs
// Le surligneur garde sa propre couleur (jaune par défaut) : changer de stylo ne le touche pas.
const couleurOutil = () => E.outil === 'surligneur' || (E.outil === 'pipette' && E.precedent === 'surligneur')
  ? (reglages.couleurSurl || '#ffd400') : reglages.couleur;
function choisirCouleur(c, recente = true) {
  if (E.outil === 'surligneur' || (E.outil === 'pipette' && E.precedent === 'surligneur')) reglages.couleurSurl = c; else reglages.couleur = c;
  if (recente) reglages.recentes = [c, ...reglages.recentes.filter(x => x !== c)].slice(0, 16);
  sauverReglages();
  if (OUTILS[E.outil]?.gomme) choisirOutil(E.dernierPinceau);
  majCouleur();
}
function majCouleur() {
  $('#e-couleur').style.background = couleurOutil();
  if (!$('#pan-couleur').classList.contains('cache')) majRecentes();
}
function majRecentes() {
  $('#pan-couleur .pn-sous').classList.toggle('cache', !reglages.recentes.length);
  $('#recentes').replaceChildren(...reglages.recentes.map(c => {
    const b = el('button', { title: c }); b.style.background = c;
    b.onclick = () => { choisirCouleur(c, false); selecteur?.definir(c); }; return b;
  }));
}
let selecteur = null;
function ouvrirCouleur() {
  selecteur?.detruire(); // recréé à chaque ouverture : la pastille « avant » montre la couleur d'ouverture
  selecteur = creerSelecteur($('#pc-selecteur'), {
    couleur: couleurOutil(),
    surChange: c => choisirCouleur(c, false),
    surFin: c => { choisirCouleur(c, true); majRecentes(); },
  });
  selecteur.definir(couleurOutil());
  majRecentes();
}
// Pastille de couleur : toucher = panneau ; glisser sur la toile = remplir la zone (comme un pot de peinture).
(() => {
  const p = $('#e-couleur'), g = $('#e-goutte');
  let d = null;
  p.addEventListener('pointerdown', e => { e.preventDefault(); d = { x: e.clientX, y: e.clientY, glisse: false }; capturer(p, e.pointerId); });
  p.addEventListener('pointermove', e => {
    if (!d) return;
    if (!d.glisse && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) { d.glisse = true; fermerPanneaux(); g.style.background = couleurOutil(); g.classList.remove('cache'); }
    if (d.glisse) { g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px'; }
  });
  const fin = e => {
    if (!d) return;
    const glisse = d.glisse; d = null; g.classList.add('cache');
    if (!glisse) { basculerPanneau('pan-couleur', p); return; }
    majZone();
    const sous = document.elementFromPoint(e.clientX, e.clientY);
    if (e.type === 'pointerup' && sous && scene.contains(sous)) remplirIci(...ecranVersPage(e.clientX, e.clientY), couleurOutil());
  };
  p.addEventListener('pointerup', fin); p.addEventListener('pointercancel', fin);
})();

// ================================================================== panneaux
const PANNEAUX = ['pan-pinceaux', 'pan-gomme', 'pan-couleur', 'pan-calques', 'pan-actions'];
function fermerPanneaux(sauf) {
  for (const id of PANNEAUX) if (id !== sauf) $('#' + id).classList.add('cache');
  for (const b of editeur.querySelectorAll('.eb .ouvert')) if (b.dataset.panneau !== sauf) b.classList.remove('ouvert');
}
function basculerPanneau(id, bouton) {
  const p = $('#' + id), ouvrirP = p.classList.contains('cache');
  fermerPanneaux(id);
  if (!ouvrirP) { p.classList.add('cache'); bouton?.classList.remove('ouvert'); return; }
  p.classList.remove('cache');
  if (id === 'pan-pinceaux') majPinceaux();
  if (id === 'pan-gomme') majGomme();
  if (id === 'pan-couleur') ouvrirCouleur();
  if (id === 'pan-calques') { E.calqueOpts = false; majCalques(); }
  if (id === 'pan-actions') majActions();
  bouton?.classList.add('ouvert');
  bouton.dataset.panneau = id;
  const r = bouton.getBoundingClientRect(), w = p.offsetWidth, haut = $('#e-barre').getBoundingClientRect().bottom + 8;
  p.style.top = haut + 'px';
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - (r.left > innerWidth / 2 ? w - 40 : 40))) + 'px';
}
$('#e-actions').onclick = () => basculerPanneau('pan-actions', $('#e-actions'));
$('#e-calques').onclick = () => basculerPanneau('pan-calques', $('#e-calques'));

// ================================================================== calques
function majCalques() {
  if (!E.doc || $('#pan-calques').classList.contains('cache')) return;
  const cs = pageActive().calques, l = $('#c-liste');
  l.replaceChildren();
  for (let i = cs.length - 1; i >= 0; i--) {
    const c = cs[i], on = i === E.calque;
    const mini = el('canvas', { width: 92, height: Math.round(92 * E.doc.h / E.doc.w) });
    if (E.cv?.calques[i]) mini.getContext('2d').drawImage(E.cv.calques[i], 0, 0, mini.width, mini.height);
    const oeil = el('button', { className: 'cq-ic' + (c.visible ? '' : ' off'), title: c.visible ? 'Masquer' : 'Afficher', innerHTML: ico(c.visible ? 'oeil' : 'oeilBarre') });
    oeil.onclick = ev => { ev.stopPropagation(); opCalque(() => { c.visible = !c.visible; }); };
    const tete = el('div', { className: 'cq-tete' },
      el('div', { className: 'cq-mini' }, mini),
      el('div', { className: 'cq-nom' }, el('b', { textContent: c.nom }),
        el('small', { textContent: `${nomFusion(c.fusion)} · ${Math.round(c.opac * 100)} %${c.verrou ? ' · verrouillé' : ''}` })),
      ...(c.verrou ? [el('span', { className: 'cq-ic', innerHTML: ico('cadenas') })] : []), oeil);
    const ligne = el('div', { className: 'cq' + (on ? ' on' : '') }, tete);
    tete.onclick = () => {
      if (!on) { E.calque = i; E.calqueOpts = false; placerLive(); majCalques(); }
      else { E.calqueOpts = !E.calqueOpts; majCalques(); }
    };
    if (on && E.calqueOpts) ligne.append(optionsCalque(c, i));
    l.append(ligne);
  }
  $('#c-fond').replaceChildren(el('span', { innerHTML: ico('page') }), el('span', { textContent: E.doc.genre === 'notes' ? 'Papier et fond' : 'Couleur de fond' }),
    (() => { const i = el('input', { type: 'color', value: E.doc.fond || '#ffffff' }); i.oninput = ev => changerFond(ev.target.value); return i; })());
}
function optionsCalque(c, i) {
  const opac = el('input', { type: 'range', min: 0, max: 100, value: Math.round(c.opac * 100) });
  let avantOpac = null;
  opac.onpointerdown = () => { avantOpac = cliche(); };
  opac.oninput = () => { c.opac = opac.value / 100; appliquerStyleCalque(E.cv.calques[i], c); };
  opac.onchange = () => { if (avantOpac) historique({ type: 'calques', page: pageActive(), avant: avantOpac, apres: cliche() }); avantOpac = null; majCalques(); };
  const fusion = el('select', {}, ...FUSIONS.map(([v, n]) => el('option', { value: v, textContent: n, selected: (c.fusion || 'normal') === v })));
  fusion.onchange = () => opCalque(() => { c.fusion = fusion.value; });
  const verrou = el('input', { type: 'checkbox', className: 'bascule', checked: !!c.verrou });
  verrou.onchange = () => opCalque(() => { c.verrou = verrou.checked; });
  const bouton = (ic, txt, f, cls = '') => { const b = el('button', { className: cls, innerHTML: ico(ic) + txt }); b.onclick = f; return b; };
  const cs = pageActive().calques;
  return el('div', { className: 'cq-opts' },
    el('label', { className: 'pn-ligne' }, el('span', { innerHTML: ico('opacite') }), 'Opacité', opac),
    el('label', { className: 'pn-ligne' }, el('span', { innerHTML: ico('fusion') }), 'Fusion', fusion),
    el('label', { className: 'pn-ligne' }, el('span', { innerHTML: ico('cadenas') }), 'Verrouiller la transparence', verrou),
    el('div', { className: 'cq-btns' },
      bouton('renommer', 'Renommer', async () => {
        const r = await modale('Renommer le calque', [{ nom: 'nom', label: 'Nom', valeur: c.nom }]);
        if (r?.nom) opCalque(() => { c.nom = r.nom; });
      }),
      bouton('dupliquer', 'Dupliquer', () => {
        if (cs.length >= MAX_CALQUES) return toast(`${MAX_CALQUES} calques maximum`);
        opCalque(() => { cs.splice(i + 1, 0, { ...nouveauCalque(), nom: c.nom + ' (copie)', opac: c.opac, fusion: c.fusion, verrou: c.verrou,
          traits: c.traits.map(t => ({ ...t, pts: t.pts.slice() })) }); E.calque = i + 1; }, true);
      }),
      bouton('fusionner', 'Fusionner ↓', () => {
        if (i === 0) return toast('Pas de calque en dessous');
        const dessous = cs[i - 1];
        if ((c.fusion && c.fusion !== 'normal') || c.verrou) toast('Le mode de fusion du calque n\'est pas conservé', 2200);
        opCalque(() => {
          // aplatir le calque du haut en un seul rendu serait plus fidèle ; ici on garde les traits,
          // sans les gommes (elles effaceraient aussi le calque du dessous)
          if (c.visible) dessous.traits = [...dessous.traits, ...c.traits.filter(t => !OUTILS[t.o]?.gomme).map(t => ({ ...t, a: Math.round((t.a ?? 1) * c.opac * 100) / 100 }))];
          cs.splice(i, 1); E.calque = i - 1;
        }, true);
      }),
      bouton('chevronH', 'Monter', () => { if (i < cs.length - 1) opCalque(() => { [cs[i], cs[i + 1]] = [cs[i + 1], cs[i]]; E.calque = i + 1; }, true); }),
      bouton('chevronB', 'Descendre', () => { if (i > 0) opCalque(() => { [cs[i], cs[i - 1]] = [cs[i - 1], cs[i]]; E.calque = i - 1; }, true); }),
      bouton('gomme', 'Effacer', () => { if (c.traits.length) opCalque(() => { c.traits = []; }, true); }),
      bouton('corbeille', 'Supprimer', () => {
        if (cs.length < 2) return toast('Il faut garder au moins un calque');
        opCalque(() => { cs.splice(i, 1); E.calque = Math.max(0, i - 1); E.calqueOpts = false; }, true);
      }, 'danger'),
    ));
}
/** Modifie les calques de la page, de façon annulable. structure : il faut reconstruire les canvas. */
function opCalque(f, structure = false) {
  const avant = cliche(); f();
  historique({ type: 'calques', page: pageActive(), avant, apres: cliche() });
  if (structure) aRendre(null);
  else { pageActive().calques.forEach((c, j) => appliquerStyleCalque(E.cv.calques[j], c)); majCalques(); }
}
$('#c-ajout').onclick = () => {
  const cs = pageActive().calques;
  if (cs.length >= MAX_CALQUES) return toast(`${MAX_CALQUES} calques maximum (mémoire de l'iPad)`);
  opCalque(() => { cs.splice(E.calque + 1, 0, nouveauCalque(cs.length + 1)); E.calque++; E.calqueOpts = false; }, true);
};
function changerFond(c) {
  E.doc.fond = c; pageEl.style.background = c; $('#m-fond').value = c;
  if (E.cv.fond) dessinerPapier(E.cv.fond.getContext('2d'), E.doc, E.R);
  modifie();
}

export const nouveauCalque = (n = 1) => ({ id: Math.random().toString(36).slice(2, 9), nom: 'Calque ' + n, visible: true, opac: 1, traits: [] });
export const nouvellePage = () => ({ calques: [nouveauCalque(1)] });

// ================================================================== pages
$('#p-prec').onclick = () => { if (E.page > 0) { montrerPage(E.page - 1); ajusterSiNotes(); } };
$('#p-suiv').onclick = () => { if (E.page < E.doc.pages.length - 1) { montrerPage(E.page + 1); ajusterSiNotes(); } };
$('#p-ajout').onclick = ajouterPage;
function ajouterPage() {
  E.doc.pages.splice(E.page + 1, 0, nouvellePage());
  montrerPage(E.page + 1); ajusterSiNotes(); modifie();
  toast(`${E.doc.genre === 'notes' ? 'Page' : 'Toile'} ${E.page + 1} ajoutée`, 1200);
}
function ajusterSiNotes() { if (E.doc.genre === 'notes') ajuster(); }

// ================================================================== actions et préférences
function majActions() {
  const o = E.ongletActions || 'doc';
  for (const b of $('#act-onglets').children) b.classList.toggle('on', b.dataset.v === o);
  for (const s of editeur.querySelectorAll('.act')) s.classList.toggle('cache', s.dataset.o !== o);
  $('#m-doigt').checked = !!reglages.doigt; $('#m-rotation').checked = reglages.rotation !== false;
  $('#m-formes').checked = reglages.formes !== false; $('#m-droite').checked = !!reglages.coteDroite;
  $('#m-courbe').value = reglages.courbe;
}
$('#act-onglets').onclick = e => { if (e.target.dataset.v) { E.ongletActions = e.target.dataset.v; majActions(); } };
function appliquerPrefs() { editeur.classList.toggle('cote-droite', !!reglages.coteDroite); }
$('#m-doigt').onchange = e => { reglages.doigt = e.target.checked; sauverReglages(); };
$('#m-rotation').onchange = e => { reglages.rotation = e.target.checked; sauverReglages(); };
$('#m-formes').onchange = e => { reglages.formes = e.target.checked; sauverReglages(); };
$('#m-droite').onchange = e => { reglages.coteDroite = e.target.checked; sauverReglages(); appliquerPrefs(); };
$('#m-courbe').oninput = e => { reglages.courbe = +e.target.value; sauverReglages(); };
$('#m-papier').onchange = e => { E.doc.papier = e.target.value; aRendre(null); modifie(); };
$('#m-fond').oninput = e => changerFond(e.target.value);
async function renommer() {
  const r = await modale('Renommer', [
    { nom: 'titre', label: 'Titre', valeur: E.meta.titre },
    { nom: 'classeur', label: E.doc.genre === 'notes' ? 'Classeur / matière' : 'Dossier', valeur: E.meta.classeur || '' }]);
  if (r) { E.meta.titre = r.titre || E.meta.titre; E.meta.classeur = r.classeur.trim(); $('#e-titre').textContent = E.meta.titre; modifie(); }
}
$('#pan-actions').addEventListener('click', async e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  fermerPanneaux();
  if (act === 'ajuster') ajuster();
  if (act === 'redresser') redresser();
  if (act === 'renommer') renommer();
  if (act === 'ajout-page') ajouterPage();
  if (act === 'suppr-page') {
    if (E.doc.pages.length < 2) return toast('Il faut garder au moins une page');
    if (!confirm(`Supprimer la page ${E.page + 1} ? (impossible à annuler)`)) return;
    const p = E.doc.pages.splice(E.page, 1)[0];
    E.hist = E.hist.filter(h => h.page !== p); E.refaire = E.refaire.filter(h => h.page !== p);
    montrerPage(Math.min(E.page, E.doc.pages.length - 1)); modifie();
  }
  if (act === 'pdf') exporterPDF();
  if (act === 'export') exporter();
  if (act === 'telecharger') telecharger();
});

// ================================================================== rendu complet d'une page
function rendrePage(i, largeurMax) {
  const d = E.doc, k = Math.min(E.R, largeurMax ? largeurMax / d.w : E.R);
  const W = Math.round(d.w * k), H = Math.round(d.h * k);
  const out = el('canvas', { width: W, height: H }), octx = out.getContext('2d');
  if (i === E.page && E.cv) { // page affichée : on réutilise ses canvas
    octx.fillStyle = d.fond || '#fff'; octx.fillRect(0, 0, W, H);
    if (E.cv.fond) octx.drawImage(E.cv.fond, 0, 0, W, H);
    d.pages[i].calques.forEach((c, j) => { if (c.visible) { octx.globalAlpha = c.opac; octx.globalCompositeOperation = compo(c.fusion); octx.drawImage(E.cv.calques[j], 0, 0, W, H); } });
    octx.globalAlpha = 1; octx.globalCompositeOperation = 'source-over'; return out;
  }
  dessinerPapier(octx, d, k);
  const cq = el('canvas', { width: W, height: H }), tmp = el('canvas', { width: W, height: H });
  for (const c of d.pages[i].calques) {
    if (!c.visible) continue;
    rendreCalque(cq.getContext('2d'), tmp, c, k);
    octx.globalAlpha = c.opac; octx.globalCompositeOperation = compo(c.fusion); octx.drawImage(cq, 0, 0);
    octx.globalAlpha = 1; octx.globalCompositeOperation = 'source-over';
  }
  cq.width = tmp.width = 0;
  return out;
}

// ================================================================== sauvegarde
function etat(t) { $('#e-etat').textContent = t; }
function modifie(majC = true) {
  E.sale = true; etat('modifié…');
  majHist();
  if (majC) majCalques(); else requestAnimationFrame(() => majCalques());
  clearTimeout(E.timer); E.timer = setTimeout(sauver, 1500);
}
export async function sauver() {
  clearTimeout(E.timer);
  if (!E.sale || !E.doc) return true;
  if (E.enregistrement) await E.enregistrement;
  if (!E.sale || !E.doc) return true;
  E.sale = false; etat('enregistrement…');
  const mini = rendrePage(0, 360);
  const meta = { ...E.meta, genre: E.doc.genre, pages: E.doc.pages.length, w: E.doc.w, h: E.doc.h };
  E.enregistrement = stock.ecrire(meta, E.doc, mini.toDataURL('image/jpeg', 0.8))
    .then(m => { E.meta.modifie = m.modifie; etat('enregistré'); return true; })
    .catch(err => { E.sale = true; etat('non enregistré'); toast((stock.AUTONOME ? 'Enregistrement impossible : ' : 'PC injoignable : ') + err.message + ' — nouvel essai dans 5 s'); E.timer = setTimeout(sauver, 5000); return false; })
    .finally(() => { E.enregistrement = null; });
  mini.width = 0;
  return E.enregistrement;
}

async function exporter() {
  await sauver();
  toast('Envoi au PC…', 10000);
  try {
    const pages = [];
    for (let i = 0; i < E.doc.pages.length; i++) { const c = rendrePage(i); pages.push(c.toDataURL('image/png')); c.width = 0; }
    const r = await api('/api/export', { methode: 'POST', corps: { titre: E.meta.titre, pages } });
    toast(`Exporté sur le PC : ${r.dossier}${r.pdf ? ' (+ PDF)' : ''}`, 5000);
  } catch (err) { toast('Export impossible : ' + err.message); }
}
// PDF fabriqué sur l'appareil, proposé dans la feuille de partage (Fichiers, AirDrop, Mail…).
async function exporterPDF() {
  await sauver();
  toast('Préparation du PDF…', 10000);
  try {
    const pages = [];
    for (let i = 0; i < E.doc.pages.length; i++) {
      const c = rendrePage(i);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
      pages.push({ octets: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height });
      c.width = 0;
    }
    const nom = `${E.meta.titre}.pdf`;
    const fichier = new File([pdfDepuisJpeg(pages, E.doc.genre === 'notes' ? 210 : null)], nom, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier], title: E.meta.titre });
    else {
      const a = el('a', { href: URL.createObjectURL(fichier), download: nom });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    toast('PDF prêt', 1500);
  } catch (err) { if (err.name !== 'AbortError') toast('Export impossible : ' + err.message); }
}
function telecharger() {
  const c = rendrePage(E.page);
  c.toBlob(async b => {
    c.width = 0;
    const f = new File([b], `${E.meta.titre} - p${E.page + 1}.png`, { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; }
    const a = el('a', { href: URL.createObjectURL(b), download: f.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, 'image/png');
}

async function quitter() {
  if (E.sortie || !E.doc) return; // un seul départ, même si on tape plusieurs fois
  E.sortie = true;
  fermerPanneaux(); finSelection(true); annulerTraitEnCours();
  const ok = await sauver();
  if (!ok && !confirm('Les derniers changements ne sont pas enregistrés. Quitter quand même ?')) { E.sortie = false; return; }
  libererCanvas(); E.doc = null; E.hist = []; E.refaire = [];
  E.quitter?.();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && E.doc) sauver(); });
