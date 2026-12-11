// Éditeur : carnets de notes (pages, papier Seyès…) et dessins (calques, pinceaux).
import { OUTILS, dessinerMorceaux, composer, rendreCalque, dessinerPapier, boite } from './moteur.js';
import { $, el, api, toast, modale, reglages, sauverReglages, pression, montrer } from './commun.js';
import * as stock from './stockage.js';
import { pdfDepuisJpeg } from './pdf.js';

const NUANCES = ['#111111', '#1f2a44', '#1f4fd1', '#d62828', '#2a9d4b', '#7b2cbf',
  '#6b7280', '#ffffff', '#ff8c00', '#ffd400', '#00b4d8', '#ff5fa2',
  '#8b5a2b', '#f4d7b0', '#0b6e4f', '#9bf6ff', '#ffadad', '#caffbf'];
const MAX_CALQUES = 8;

const E = {
  meta: null, doc: null, page: 0, calque: 0, outil: 'stylo', precedent: 'stylo',
  vue: { x: 0, y: 0, s: 1 }, R: 1, cv: null, hist: [], refaire: [],
  sale: false, timer: null, enregistrement: null, quitter: null,
};
const scene = $('#scene'), pageEl = $('#page');

// ================================================================== ouverture
export function ouvrir(meta, doc, surQuitter) {
  E.meta = meta; E.doc = doc; E.page = 0; E.hist = []; E.refaire = []; E.sale = false;
  E.quitter = surQuitter;
  E.R = doc.genre === 'notes' ? 1.6 : Math.min(1, 2900 / Math.max(doc.w, doc.h));
  E.outil = doc.genre === 'notes' ? 'stylo' : 'pinceau';
  if (!OUTILS[E.outil]) E.outil = 'stylo';
  $('#e-titre').textContent = meta.titre;
  $('#e-pages').classList.toggle('cache', false);
  $('#p-ajout').textContent = doc.genre === 'notes' ? '＋ page' : '＋ toile';
  document.querySelector('.ligne.papier').classList.toggle('cache', doc.genre !== 'notes');
  $('#m-papier').value = doc.papier || 'seyes';
  $('#m-fond').value = doc.fond || '#ffffff';
  $('#m-doigt').checked = reglages.doigt;
  construireOutils();
  montrer('editeur');
  montrerPage(0);
  ajuster();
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
  libererCanvas();
  E.page = Math.max(0, Math.min(i, E.doc.pages.length - 1));
  const page = E.doc.pages[E.page];
  E.calque = Math.min(E.calque, page.calques.length - 1);
  pageEl.style.width = E.doc.w + 'px'; pageEl.style.height = E.doc.h + 'px';
  pageEl.style.background = E.doc.fond || '#fff';
  pageEl.innerHTML = '';
  E.cv = { fond: null, calques: [], live: nouveauCanvas(), tmp: nouveauCanvas() };
  if (E.doc.genre === 'notes') {
    E.cv.fond = nouveauCanvas();
    dessinerPapier(E.cv.fond.getContext('2d'), E.doc, E.R);
    pageEl.append(E.cv.fond);
  }
  page.calques.forEach((c, k) => {
    const cv = nouveauCanvas();
    rendreCalque(cv.getContext('2d'), E.cv.tmp, c, E.R);
    appliquerStyleCalque(cv, c);
    E.cv.calques.push(cv); pageEl.append(cv);
  });
  placerLive();
  $('#p-num').textContent = `${E.page + 1} / ${E.doc.pages.length}`;
  $('#p-prec').disabled = E.page === 0;
  $('#p-suiv').disabled = E.page === E.doc.pages.length - 1;
  majCalques();
}

function appliquerStyleCalque(cv, c) {
  cv.style.opacity = c.opac; cv.style.display = c.visible ? '' : 'none';
  cv.style.mixBlendMode = c.fusion || 'normal';
}
// Modes de fusion des calques (mêmes noms en CSS et pour le canvas : l'export rend pareil que l'écran).
export const FUSIONS = [['normal', 'Normal'], ['multiply', 'Produit'], ['screen', 'Superposition claire'],
  ['overlay', 'Incrustation'], ['soft-light', 'Lumière douce'], ['darken', 'Obscurcir'], ['lighten', 'Éclaircir'],
  ['color-burn', 'Densité couleur +'], ['color-dodge', 'Densité couleur −'], ['hue', 'Teinte'], ['color', 'Couleur'], ['luminosity', 'Luminosité']];
const compo = f => !f || f === 'normal' ? 'source-over' : f;
function placerLive() {
  const ref = E.cv.calques[E.calque];
  ref.after(E.cv.live);
}
const calqueActif = () => E.doc.pages[E.page].calques[E.calque];

// ================================================================== vue
function appliquerVue() {
  const v = E.vue;
  pageEl.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`;
}
function borner() {
  const v = E.vue, sw = scene.clientWidth, sh = scene.clientHeight, m = 120;
  const w = E.doc.w * v.s, h = E.doc.h * v.s;
  v.x = Math.min(sw - m, Math.max(m - w, v.x));
  v.y = Math.min(sh - m, Math.max(m - h, v.y));
}
export function ajuster() {
  // la barre d'outils (en haut) et la barre des pages (en bas) flottent au-dessus de la scène
  const haut = $('#editeur .barre').getBoundingClientRect().bottom + 10, bas = 70;
  const sw = scene.clientWidth, sh = scene.clientHeight - haut - bas, d = E.doc;
  let s;
  if (d.genre === 'notes') s = Math.min((sw - 24) / d.w, 1.2);
  else s = Math.min((sw - 24) / d.w, (sh - 12) / d.h);
  E.vue = { s, x: (sw - d.w * s) / 2, y: haut + (d.genre === 'notes' ? 0 : (sh - d.h * s) / 2) };
  appliquerVue();
}
window.addEventListener('resize', () => { if (E.doc && !$('#editeur').classList.contains('cache')) ajuster(); });

function versPage(e) {
  const r = pageEl.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * E.doc.w, (e.clientY - r.top) / r.height * E.doc.h];
}

// ================================================================== tracé
let T = null; // trait en cours : { t, id, fait, ctx, lx, ly, minuterie, ligne, ancre }

function debutTrait(e) {
  if (E.outil === 'pipette') { pipette(e); return; }
  fermerPops();
  const o = OUTILS[E.outil];
  if (o.remplir) { remplirIci(e); return; }
  const t = {
    o: E.outil, c: o.gomme ? '#000' : couleurOutil(),
    s: taille(), a: o.gomme ? 1 : opacite(), pts: [],
  };
  const live = E.cv.live;
  live.style.opacity = t.a; live.style.mixBlendMode = o.multiply ? 'multiply' : 'normal';
  const ctx = o.gomme ? E.cv.calques[E.calque].getContext('2d') : live.getContext('2d');
  if (o.gomme) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; }
  T = { t, id: e.pointerId, doigt: e.pointerType === 'touch', fait: 0, ctx, lx: null, ly: null, ligne: false, ancre: null, minuterie: null };
  scene.setPointerCapture?.(e.pointerId);
  ajouterPoints(e);
}

function ajouterPoints(e) {
  const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
  const k = reglages.lissage, p = T.t.pts;
  for (const ev of evs) {
    let [x, y] = versPage(ev);
    const pr = ev.pointerType === 'pen' ? pression(ev.pressure || 0) : ev.pointerType === 'touch' ? 0.6 : 0.6;
    if (T.lx !== null && k > 0) { x = T.lx + (x - T.lx) * (1 - k); y = T.ly + (y - T.ly) * (1 - k); }
    T.lx = x; T.ly = y;
    if (T.ligne) { // ligne droite : seul le point final bouge
      p[3] = r1(x); p[4] = r1(y);
      continue;
    }
    const n = p.length;
    if (n && Math.hypot(x - p[n - 3], y - p[n - 2]) < 0.5) { p[n - 1] = Math.max(p[n - 1], r2(pr)); continue; }
    p.push(r1(x), r1(y), r2(pr));
  }
  if (T.ligne) { redessinerLive(); return; }
  const n = p.length / 3;
  dessinerMorceaux(T.ctx, T.t, E.R, T.fait, n - 1, false);
  T.fait = Math.max(T.fait, n - 1);
  surveillerLigne();
}
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

// Rester immobile ~0,6 s en fin de trait le transforme en ligne droite.
function surveillerLigne() {
  const p = T.t.pts, n = p.length;
  if (OUTILS[T.t.o].gomme || n < 12) return;
  const x = p[n - 3], y = p[n - 2];
  if (T.ancre && Math.hypot(x - T.ancre[0], y - T.ancre[1]) < 4) return;
  T.ancre = [x, y];
  clearTimeout(T.minuterie);
  T.minuterie = setTimeout(() => {
    if (!T || T.ligne) return;
    const q = T.t.pts, m = q.length;
    let moy = 0; for (let i = 2; i < m; i += 3) moy += q[i]; moy /= m / 3;
    T.t.pts = [q[0], q[1], r2(moy), q[m - 3], q[m - 2], r2(moy)];
    T.ligne = true;
    redessinerLive();
  }, 600);
}

function redessinerLive() {
  const ctx = E.cv.live.getContext('2d');
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  dessinerMorceaux(ctx, T.t, E.R, 0, 1e9, true);
}

function finTrait() {
  if (!T) return;
  clearTimeout(T.minuterie);
  const t = T.t, o = OUTILS[t.o];
  if (!T.ligne) dessinerMorceaux(T.ctx, t, E.R, T.fait, 1e9, true);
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
  historique({ type: 'ajout', page: E.doc.pages[E.page], calque: c, trait: t });
}

// Pot de peinture : un « trait » d'un seul point, rejoué au rendu comme les autres (annulable).
function remplirIci(e) {
  const [x, y] = versPage(e);
  if (x < 0 || y < 0 || x >= E.doc.w || y >= E.doc.h) return;
  const t = { o: 'remplir', c: couleurOutil(), s: 0, a: opacite(), pts: [r1(x), r1(y), 0] };
  const c = calqueActif();
  composer(E.cv.calques[E.calque].getContext('2d'), null, t, E.R, c.verrou);
  c.traits.push(t);
  historique({ type: 'ajout', page: E.doc.pages[E.page], calque: c, trait: t });
}

function annulerTraitEnCours() {
  if (!T) return;
  clearTimeout(T.minuterie);
  if (OUTILS[T.t.o].gomme) { T.ctx.restore(); rerendre(calqueActif()); }
  const l = E.cv.live.getContext('2d'); l.clearRect(0, 0, l.canvas.width, l.canvas.height);
  T = null;
}

// ================================================================== historique
function historique(h) {
  E.hist.push(h); if (E.hist.length > 300) E.hist.shift();
  E.refaire = [];
  modifie();
}
function rerendre(calque) {
  const i = E.doc.pages[E.page].calques.indexOf(calque);
  if (i >= 0) rendreCalque(E.cv.calques[i].getContext('2d'), E.cv.tmp, calque, E.R);
}
function allerA(page) {
  const i = E.doc.pages.indexOf(page);
  if (i >= 0 && i !== E.page) montrerPage(i);
}
function annuler() {
  const h = E.hist.pop(); if (!h) return;
  allerA(h.page);
  if (h.type === 'ajout') { h.calque.traits.splice(h.calque.traits.lastIndexOf(h.trait), 1); rerendre(h.calque); }
  else if (h.type === 'effacer') { h.calque.traits = h.avant; rerendre(h.calque); }
  E.refaire.push(h); modifie();
}
function refaire() {
  const h = E.refaire.pop(); if (!h) return;
  allerA(h.page);
  if (h.type === 'ajout') { h.calque.traits.push(h.trait); rerendre(h.calque); }
  else if (h.type === 'effacer') { h.calque.traits = []; rerendre(h.calque); }
  E.hist.push(h); modifie();
}

// ================================================================== pipette
function pipette(e) {
  const [x, y] = versPage(e);
  const X = Math.floor(x * E.R), Y = Math.floor(y * E.R);
  if (X < 0 || Y < 0 || x > E.doc.w || y > E.doc.h) return;
  const hex = E.doc.fond || '#ffffff';
  let c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const couches = [...(E.cv.fond ? [[E.cv.fond, 1]] : []),
    ...E.doc.pages[E.page].calques.map((cq, i) => cq.visible ? [E.cv.calques[i], cq.opac] : null).filter(Boolean)];
  for (const [cv, op] of couches) {
    const d = cv.getContext('2d').getImageData(X, Y, 1, 1).data, a = d[3] / 255 * op;
    c = c.map((v, i) => v * (1 - a) + d[i] * a);
  }
  choisirCouleur('#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
  choisirOutil(E.precedent);
}

// ================================================================== gestes
const doigts = new Map();
let geste = null; // { vue0, c0, d0, t0, max, bouge, ignore }

function centre() {
  const l = [...doigts.values()];
  const cx = l.reduce((s, p) => s + p.x, 0) / l.length, cy = l.reduce((s, p) => s + p.y, 0) / l.length;
  const d = l.length > 1 ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) : 0;
  return { cx, cy, d };
}
function debutGeste() {
  const c = centre();
  geste = { ...(geste || { t0: performance.now(), max: 0, bouge: 0, vueDepart: { ...E.vue } }),
    vue0: { ...E.vue }, c0: c };
  geste.max = Math.max(geste.max, doigts.size);
}
function majGeste() {
  const c = centre(), g = geste, v0 = g.vue0;
  g.bouge = Math.max(g.bouge, Math.hypot(c.cx - g.c0.cx, c.cy - g.c0.cy), Math.abs(c.d - g.c0.d));
  const r = scene.getBoundingClientRect();
  let s = v0.s;
  if (doigts.size > 1 && g.c0.d > 0) s = Math.min(8, Math.max(0.08, v0.s * c.d / g.c0.d));
  const px = (g.c0.cx - r.left - v0.x) / v0.s, py = (g.c0.cy - r.top - v0.y) / v0.s;
  E.vue = { s, x: c.cx - r.left - px * s, y: c.cy - r.top - py * s };
  borner(); appliquerVue();
}

scene.addEventListener('pointerdown', e => {
  if (!E.doc) return;
  const doigt = e.pointerType === 'touch';
  if (T && T.doigt && doigt) annulerTraitEnCours(); // 2e doigt : c'était un geste, pas un trait
  else if (T) return; // paume pendant l'écriture
  else if (!doigt || (reglages.doigt && !doigts.size && !geste)) {
    if (geste && !doigt) { E.vue = geste.vueDepart; appliquerVue(); geste.ignore = true; } // paume posée avant le stylet
    e.preventDefault();
    debutTrait(e);
    return;
  }
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  debutGeste();
});
scene.addEventListener('pointermove', e => {
  if (T && e.pointerId === T.id) { e.preventDefault(); ajouterPoints(e); return; }
  if (!doigts.has(e.pointerId) || !geste || geste.ignore) return;
  doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  majGeste();
});
function finPointeur(e) {
  if (T && e.pointerId === T.id) { finTrait(); return; }
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (doigts.size) { debutGeste(); return; }
  const g = geste; geste = null;
  if (!g || g.ignore) return;
  if (performance.now() - g.t0 < 320 && g.bouge < 12) {
    if (g.max === 2) { annuler(); toast('↶ Annulé', 900); }
    else if (g.max === 3) { refaire(); toast('↷ Rétabli', 900); }
  }
}
scene.addEventListener('pointerup', finPointeur);
scene.addEventListener('pointercancel', finPointeur);
scene.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
scene.addEventListener('wheel', e => { // souris / trackpad sur PC
  e.preventDefault();
  const r = scene.getBoundingClientRect();
  if (e.ctrlKey) {
    const v = E.vue, s = Math.min(8, Math.max(0.08, v.s * Math.exp(-e.deltaY * 0.01)));
    const px = (e.clientX - r.left - v.x) / v.s, py = (e.clientY - r.top - v.y) / v.s;
    E.vue = { s, x: e.clientX - r.left - px * s, y: e.clientY - r.top - py * s };
  } else { E.vue.x -= e.deltaX; E.vue.y -= e.deltaY; }
  borner(); appliquerVue();
}, { passive: false });
document.addEventListener('keydown', e => {
  if ($('#editeur').classList.contains('cache') || e.target.matches('input,textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? refaire() : annuler(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); refaire(); }
});

// ================================================================== outils et couleurs
const cleOutil = () => E.doc.genre + ':' + E.outil;
const taille = () => reglages.tailles[cleOutil()] ?? OUTILS[E.outil].taille * (E.doc.genre === 'dessin' ? 1.6 : 1);
const opacite = () => reglages.opac[cleOutil()] ?? OUTILS[E.outil].a;

function construireOutils() {
  const g = $('#e-outils'); g.innerHTML = '';
  for (const [k, o] of Object.entries(OUTILS)) {
    if (o.art && E.doc.genre === 'notes') continue;
    const b = el('button', { className: 'btn icone outil', textContent: o.ico, title: o.nom });
    b.dataset.outil = k;
    b.onclick = () => { if (E.outil === k) basculerPop('#pop-taille'); else choisirOutil(k); };
    g.append(b);
  }
  choisirOutil(E.outil);
  choisirCouleur(reglages.couleur, false);
}
function choisirOutil(k) {
  if (k !== 'pipette') E.precedent = k;
  E.outil = k;
  for (const b of document.querySelectorAll('#e-outils .outil')) b.classList.toggle('actif', b.dataset.outil === k);
  majTaille(); majCouleur();
}
// Le surligneur garde sa propre couleur (jaune par défaut) : changer de stylo ne le touche pas.
const couleurOutil = () => E.outil === 'surligneur' ? (reglages.couleurSurl || '#ffd400') : reglages.couleur;
function choisirCouleur(c, recente = true) {
  if (E.outil === 'surligneur') reglages.couleurSurl = c; else reglages.couleur = c;
  if (recente) reglages.recentes = [c, ...reglages.recentes.filter(x => x !== c)].slice(0, 8);
  sauverReglages();
  if (OUTILS[E.outil]?.gomme || E.outil === 'pipette') choisirOutil(E.precedent === 'gomme' ? 'stylo' : E.precedent);
  majCouleur();
}
function majCouleur() {
  const c = couleurOutil();
  $('#e-couleur').style.background = c; $('#c-perso').value = c;
  majNuancier();
}
function majNuancier() {
  const rond = c => {
    const b = el('button', { className: c === couleurOutil() ? 'choisi' : '' });
    b.style.background = c; b.onclick = () => choisirCouleur(c); return b;
  };
  $('#nuancier').replaceChildren(...NUANCES.map(rond));
  $('#recentes').replaceChildren(...reglages.recentes.map(rond));
}
function majTaille() {
  if (!E.doc || E.outil === 'pipette') return;
  const s = taille(), a = opacite();
  $('#t-taille').value = s; $('#t-taille-v').textContent = s;
  $('#t-opac').value = Math.round(a * 100); $('#t-opac-v').textContent = Math.round(a * 100) + ' %';
  $('#t-lisse').value = Math.round(reglages.lissage * 100); $('#t-lisse-v').textContent = Math.round(reglages.lissage * 100) + ' %';
  const pt = $('#e-taille-pt'), d = Math.max(4, Math.min(26, s * E.vue.s * 1.2 + 3));
  pt.style.width = pt.style.height = d + 'px';
}
$('#t-taille').oninput = e => { reglages.tailles[cleOutil()] = +e.target.value; sauverReglages(); majTaille(); };
$('#t-opac').oninput = e => { reglages.opac[cleOutil()] = e.target.value / 100; sauverReglages(); majTaille(); };
$('#t-lisse').oninput = e => { reglages.lissage = e.target.value / 100; sauverReglages(); majTaille(); };
$('#c-perso').oninput = e => choisirCouleur(e.target.value);

// ================================================================== popovers
const POPS = ['#pop-couleur', '#pop-taille', '#pop-calques', '#pop-plus'];
function fermerPops(sauf) { for (const p of POPS) if (p !== sauf) $(p).classList.add('cache'); }
function basculerPop(id) { fermerPops(id); $(id).classList.toggle('cache'); if (id === '#pop-taille') majTaille(); }
$('#e-couleur').onclick = () => { majNuancier(); basculerPop('#pop-couleur'); };
$('#e-taille').onclick = () => basculerPop('#pop-taille');
$('#e-calques').onclick = () => { majCalques(); basculerPop('#pop-calques'); };
$('#e-plus').onclick = () => basculerPop('#pop-plus');
$('#e-annuler').onclick = annuler;
$('#e-refaire').onclick = refaire;

// ================================================================== calques
function majCalques() {
  if (!E.doc) return;
  const cs = E.doc.pages[E.page].calques;
  const l = $('#c-liste'); l.innerHTML = '';
  for (let i = cs.length - 1; i >= 0; i--) {
    const c = cs[i];
    const oeil = el('button', { className: 'oeil' + (c.visible ? '' : ' off'), textContent: '👁' });
    oeil.onclick = ev => { ev.stopPropagation(); c.visible = !c.visible; appliquerStyleCalque(E.cv.calques[i], c); modifie(); majCalques(); };
    const ligne = el('div', { className: 'calque' + (i === E.calque ? ' actif' : '') }, oeil,
      el('span', { className: 'nomc', textContent: c.nom }),
      el('span', { className: 'etat', textContent: c.traits.length + ' traits' }));
    ligne.onclick = () => { E.calque = i; placerLive(); majCalques(); };
    ligne.ondblclick = async () => {
      const r = await modale('Renommer le calque', [{ nom: 'nom', label: 'Nom', valeur: c.nom }]);
      if (r?.nom) { c.nom = r.nom; modifie(); majCalques(); }
    };
    l.append(ligne);
  }
  $('#c-opac').value = Math.round(cs[E.calque].opac * 100);
  $('#c-fusion').value = cs[E.calque].fusion || 'normal';
  $('#c-verrou').checked = !!cs[E.calque].verrou;
}
$('#c-fusion').replaceChildren(...FUSIONS.map(([v, n]) => el('option', { value: v, textContent: n })));
$('#c-fusion').onchange = e => { const c = calqueActif(); c.fusion = e.target.value; appliquerStyleCalque(E.cv.calques[E.calque], c); modifie(); };
$('#c-verrou').onchange = e => { calqueActif().verrou = e.target.checked; modifie(); };
$('#c-opac').oninput = e => { const c = calqueActif(); c.opac = e.target.value / 100; appliquerStyleCalque(E.cv.calques[E.calque], c); modifie(); };
$('#c-ajout').onclick = () => {
  const cs = E.doc.pages[E.page].calques;
  if (cs.length >= MAX_CALQUES) return toast(`${MAX_CALQUES} calques maximum (mémoire de l'iPad)`);
  cs.splice(E.calque + 1, 0, nouveauCalque(cs.length + 1));
  E.calque++; montrerPage(E.page); modifie();
};
$('#c-suppr').onclick = () => {
  const cs = E.doc.pages[E.page].calques;
  if (cs.length < 2) return toast('Il faut garder au moins un calque');
  const c = cs[E.calque];
  if (c.traits.length && !confirm(`Supprimer « ${c.nom} » et ses ${c.traits.length} traits ?`)) return;
  cs.splice(E.calque, 1);
  E.hist = E.hist.filter(h => h.calque !== c); E.refaire = E.refaire.filter(h => h.calque !== c);
  E.calque = Math.max(0, E.calque - 1); montrerPage(E.page); modifie();
};
function deplacerCalque(d) {
  const cs = E.doc.pages[E.page].calques, j = E.calque + d;
  if (j < 0 || j >= cs.length) return;
  [cs[E.calque], cs[j]] = [cs[j], cs[E.calque]]; E.calque = j; montrerPage(E.page); modifie();
}
$('#c-haut').onclick = () => deplacerCalque(1);
$('#c-bas').onclick = () => deplacerCalque(-1);

export const nouveauCalque = n => ({ id: Math.random().toString(36).slice(2, 9), nom: 'Calque ' + n, visible: true, opac: 1, traits: [] });
export const nouvellePage = () => ({ calques: [nouveauCalque(1)] });

// ================================================================== pages
$('#p-prec').onclick = () => { montrerPage(E.page - 1); ajusterSiNotes(); };
$('#p-suiv').onclick = () => { montrerPage(E.page + 1); ajusterSiNotes(); };
$('#p-ajout').onclick = () => {
  E.doc.pages.splice(E.page + 1, 0, nouvellePage());
  montrerPage(E.page + 1); ajusterSiNotes(); modifie();
};
function ajusterSiNotes() { if (E.doc.genre === 'notes') ajuster(); }

// ================================================================== menu ⋯
$('#m-papier').onchange = e => { E.doc.papier = e.target.value; montrerPage(E.page); modifie(); };
$('#m-fond').oninput = e => { E.doc.fond = e.target.value; pageEl.style.background = e.target.value; if (E.cv.fond) dessinerPapier(E.cv.fond.getContext('2d'), E.doc, E.R); modifie(); };
$('#m-doigt').onchange = e => { reglages.doigt = e.target.checked; sauverReglages(); };
$('#pop-plus').onclick = async e => {
  const act = e.target.dataset?.act; if (!act) return;
  fermerPops();
  if (act === 'ajuster') ajuster();
  if (act === 'renommer') {
    const r = await modale('Renommer', [
      { nom: 'titre', label: 'Titre', valeur: E.meta.titre },
      { nom: 'classeur', label: 'Classeur / matière', valeur: E.meta.classeur || '' }]);
    if (r) { E.meta.titre = r.titre || E.meta.titre; E.meta.classeur = r.classeur.trim(); $('#e-titre').textContent = E.meta.titre; modifie(); }
  }
  if (act === 'effacer') {
    const c = calqueActif(); if (!c.traits.length) return;
    historique({ type: 'effacer', page: E.doc.pages[E.page], calque: c, avant: c.traits });
    c.traits = []; rerendre(c); toast('Calque effacé — ↶ pour revenir');
  }
  if (act === 'suppr-page') {
    if (E.doc.pages.length < 2) return toast('Il faut garder au moins une page');
    if (!confirm(`Supprimer la page ${E.page + 1} ? (impossible à annuler)`)) return;
    const p = E.doc.pages.splice(E.page, 1)[0];
    E.hist = E.hist.filter(h => h.page !== p); E.refaire = E.refaire.filter(h => h.page !== p);
    montrerPage(Math.min(E.page, E.doc.pages.length - 1)); modifie();
  }
  if (act === 'export') exporter();
  if (act === 'telecharger') telecharger();
};
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.pop') && !e.target.closest('.barre')) fermerPops();
}, true);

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
function modifie() {
  E.sale = true; etat('● modifié');
  if (!$('#pop-calques').classList.contains('cache')) majCalques();
  clearTimeout(E.timer); E.timer = setTimeout(sauver, 1500);
}
export async function sauver() {
  clearTimeout(E.timer);
  if (!E.sale || !E.doc) return true;
  if (E.enregistrement) await E.enregistrement;
  E.sale = false; etat('enregistrement…');
  const mini = rendrePage(0, 360);
  const meta = { ...E.meta, genre: E.doc.genre, pages: E.doc.pages.length, w: E.doc.w, h: E.doc.h };
  E.enregistrement = stock.ecrire(meta, E.doc, mini.toDataURL('image/jpeg', 0.8))
    .then(m => { E.meta.modifie = m.modifie; etat('✓ enregistré'); return true; })
    .catch(err => { E.sale = true; etat('⚠ non enregistré'); toast((stock.AUTONOME ? 'Enregistrement impossible : ' : 'PC injoignable : ') + err.message + ' — nouvel essai dans 5 s'); E.timer = setTimeout(sauver, 5000); return false; })
    .finally(() => { E.enregistrement = null; });
  mini.width = 0;
  return E.enregistrement;
}

async function exporter() {
  await sauver();
  toast('Export en cours…', 10000);
  if (stock.AUTONOME) return exporterPDF();
  try {
    const pages = [];
    for (let i = 0; i < E.doc.pages.length; i++) { const c = rendrePage(i); pages.push(c.toDataURL('image/png')); c.width = 0; }
    const r = await api('/api/export', { methode: 'POST', corps: { titre: E.meta.titre, pages } });
    toast(`Exporté sur le PC : ${r.dossier}${r.pdf ? ' (+ PDF)' : ''}`, 5000);
  } catch (err) { toast('Export impossible : ' + err.message); }
}
// Sans PC : un PDF fabriqué sur l'iPad, proposé dans la feuille de partage (Fichiers, AirDrop, Mail…).
async function exporterPDF() {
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
    toast('PDF prêt');
  } catch (err) { if (err.name !== 'AbortError') toast('Export impossible : ' + err.message); }
}

function telecharger() {
  const c = rendrePage(E.page);
  c.toBlob(b => {
    const a = el('a', { href: URL.createObjectURL(b), download: `${E.meta.titre} - p${E.page + 1}.png` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000); c.width = 0;
  }, 'image/png');
}

$('#e-retour').onclick = async () => {
  fermerPops();
  const ok = await sauver();
  if (!ok && !confirm('Les derniers changements ne sont pas enregistrés. Quitter quand même ?')) return;
  libererCanvas(); E.doc = null;
  E.quitter?.();
};
document.addEventListener('visibilitychange', () => { if (document.hidden && E.doc) sauver(); });
