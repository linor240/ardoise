// Mode tablette graphique : l'iPad pilote le stylet Windows du PC.
import { $, el, cle, toast, reglages, sauverReglages, pression, montrer } from './commun.js';

const surf = $('#t-surface'), img = $('#t-apercu'), curseur = $('#t-curseur'), msg = $('#t-message');
const S = { ws: null, ecrans: [], ecran: 0, apercu: true, attente: false, dernier: 0,
  bas: false, survol: false, gomme: false, tenues: new Set(), quitter: null, verrou: null };

function envoyer(o) { if (S.ws?.readyState === 1) S.ws.send(JSON.stringify(o)); }

export function ouvrirTablette(surQuitter) {
  S.quitter = surQuitter;
  S.attente = false; S.attenteDepuis = 0; // une image demandée avant de quitter ne reviendra jamais
  montrer('tablette');
  construireBarre();
  msg.textContent = 'Connexion au PC…'; msg.classList.remove('cache');
  const ws = new WebSocket(`ws://${location.host}/ws?k=${encodeURIComponent(cle())}`);
  ws.binaryType = 'blob';
  S.ws = ws;
  ws.onmessage = ev => {
    if (typeof ev.data !== 'string') return image(ev.data);
    const m = JSON.parse(ev.data);
    if (m.t === 'ecrans') {
      S.ecrans = m.ecrans;
      // écran choisi la dernière fois (repéré par sa position, pas par son numéro)
      const i = S.ecrans.findIndex(e => cleEcran(e) === reglages.ecran);
      S.ecran = i >= 0 ? i : 0;
      envoyer({ t: 'ecran', i: S.ecran }); // le PC répond par le mode (pression ou souris)
      disposer();
      msg.innerHTML = m.stylet
        ? 'Connecté ✓<br>Dessine ici : le stylet Windows suit l\'Apple Pencil (pression + inclinaison).'
        : 'Connecté, mais sans pression : ' + m.erreur + '<br>Le Pencil pilotera la souris.';
      setTimeout(() => S.apercu && msg.classList.add('cache'), 2500);
      if (S.apercu) demanderImage();
    }
    if (m.t === 'mode') {
      S.pression = m.pression;
      if (!m.pression) toast('Stylet Windows indisponible : le Pencil pilote la souris, sans pression.', 6000);
    }
    if (m.t === 'erreur') toast('PC : ' + m.msg);
  };
  ws.onclose = () => { if (S.ws === ws) { msg.classList.remove('cache'); msg.innerHTML = 'Déconnecté du PC.<br>Le serveur tourne-t-il ? <br><br>Touchez pour réessayer.'; S.ws = null; } };
  navigator.wakeLock?.request('screen').then(v => S.verrou = v).catch(() => {});
}

function fermer() {
  envoyer({ t: 's', e: [['leave', 0, 0, 0, 0, 0]] });
  for (const k of S.tenues) envoyer({ t: 'tenir', k, bas: false });
  S.tenues.clear();
  const ws = S.ws; S.ws = null; ws?.close();
  S.verrou?.release?.(); S.verrou = null;
  if (img.src) URL.revokeObjectURL(img.src); img.removeAttribute('src');
  S.quitter?.();
}

const cleEcran = e => `${e.x},${e.y},${e.w},${e.h}`;
const nomEcran = i => S.ecrans[i]?.principal ? `Écran ${i + 1} (principal Windows)` : `Écran ${i + 1}`;

// ------------------------------------------------------------------ surface au format de l'écran
function disposer() {
  const e = S.ecrans[S.ecran]; if (!e) return;
  const z = $('#t-zone'), zw = z.clientWidth - 8, zh = z.clientHeight - 8, r = e.w / e.h;
  const w = Math.min(zw, zh * r), h = w / r;
  surf.style.width = w + 'px'; surf.style.height = h + 'px';
}
window.addEventListener('resize', () => { if (!$('#tablette').classList.contains('cache')) disposer(); });

// ------------------------------------------------------------------ aperçu de l'écran du PC
function demanderImage() {
  if (S.attente && performance.now() - S.attenteDepuis > 3000) S.attente = false; // image perdue : on redemande
  if (!S.apercu || S.attente || !S.ws) return;
  S.attente = true; S.attenteDepuis = performance.now();
  envoyer({ t: 'image', w: Math.round(surf.clientWidth * Math.min(2, devicePixelRatio)) });
}
// filet de sécurité : si une image se perd, l'aperçu repart tout seul
setInterval(() => { if (!$('#tablette').classList.contains('cache')) demanderImage(); }, 1000);

function image(blob) {
  S.attente = false;
  const ancien = img.src;
  img.src = URL.createObjectURL(blob);
  if (ancien) URL.revokeObjectURL(ancien);
  const ecart = performance.now() - S.dernier; S.dernier = performance.now();
  setTimeout(demanderImage, Math.max(0, 66 - ecart)); // ~15 images/s maximum
}

// ------------------------------------------------------------------ stylet
function pos(ev) {
  const r = surf.getBoundingClientRect();
  return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
}
function entree(genre, ev) {
  const [x, y] = pos(ev);
  const p = genre === 'down' || genre === 'move' ? (ev.pointerType === 'pen' ? pression(ev.pressure || 0) : 0.5) : 0;
  return [genre, +x.toFixed(5), +y.toFixed(5), +p.toFixed(3), Math.round(ev.tiltX || 0), Math.round(ev.tiltY || 0)];
}
function montrerCurseur(ev) {
  const r = surf.getBoundingClientRect();
  curseur.style.display = 'block';
  curseur.style.left = (ev.clientX - r.left) + 'px'; curseur.style.top = (ev.clientY - r.top) + 'px';
}

const doigts = new Map();
let g = null; // geste à deux doigts : { t0, max, bouge, cy, d0, accY, accZ, mode }

surf.addEventListener('pointerdown', ev => {
  if (!S.ws) { if (!$('#tablette').classList.contains('cache')) ouvrirTablette(S.quitter); return; }
  if (ev.pointerType === 'touch') return toucher(ev);
  ev.preventDefault();
  surf.setPointerCapture(ev.pointerId);
  S.bas = true;
  envoyer({ t: 's', e: [entree('down', ev)] });
  montrerCurseur(ev);
});
surf.addEventListener('pointermove', ev => {
  if (ev.pointerType === 'touch') return bougerDoigt(ev);
  if (S.bas) {
    const evs = ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev];
    envoyer({ t: 's', e: evs.map(x => entree('move', x)) });
  } else if (ev.pointerType === 'pen' || ev.pointerType === 'mouse') {
    if (ev.pointerType === 'pen') S.survol = true;
    envoyer({ t: 's', e: [entree('hover', ev)] });
  }
  montrerCurseur(ev);
});
function lever(ev) {
  if (ev.pointerType === 'touch') return leverDoigt(ev);
  if (!S.bas) return;
  S.bas = false;
  const e = [entree('up', ev)];
  if (!S.survol) e.push(entree('leave', ev)); // iPad sans survol du Pencil : le stylet quitte la portée
  envoyer({ t: 's', e });
}
surf.addEventListener('pointerup', lever);
surf.addEventListener('pointercancel', lever);
surf.addEventListener('pointerleave', ev => {
  if (ev.pointerType !== 'touch' && !S.bas) { envoyer({ t: 's', e: [entree('leave', ev)] }); curseur.style.display = 'none'; }
});
surf.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

// ------------------------------------------------------------------ doigts : 2 doigts = défiler / zoomer, tap 2 doigts = clic droit
function infos() {
  const l = [...doigts.values()];
  return { cy: (l[0].y + (l[1]?.y ?? l[0].y)) / 2, d: l[1] ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) : 0 };
}
function toucher(ev) {
  if (S.bas) return; // paume pendant le dessin
  doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (!g) g = { t0: performance.now(), max: 0, bouge: 0, accY: 0, accZ: 0, mode: null };
  g.max = Math.max(g.max, doigts.size);
  Object.assign(g, infos());
}
function bougerDoigt(ev) {
  if (!doigts.has(ev.pointerId) || !g) return;
  doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (doigts.size !== 2) return;
  const i = infos(), dy = i.cy - g.cy, dd = i.d - g.d;
  g.bouge += Math.abs(dy) + Math.abs(dd);
  if (!g.mode && g.bouge > 14) g.mode = Math.abs(dd) > Math.abs(dy) ? 'zoom' : 'defil';
  if (g.mode === 'defil') {
    g.accY += dy;
    while (Math.abs(g.accY) >= 20) { const s = Math.sign(g.accY); envoyer({ t: 'molette', dy: 120 * s }); g.accY -= 20 * s; }
  } else if (g.mode === 'zoom') {
    g.accZ += dd;
    while (Math.abs(g.accZ) >= 30) {
      const s = Math.sign(g.accZ);
      envoyer({ t: 'tenir', k: 'ctrl', bas: true }); envoyer({ t: 'molette', dy: 120 * s }); envoyer({ t: 'tenir', k: 'ctrl', bas: S.tenues.has('ctrl') });
      g.accZ -= 30 * s;
    }
  }
  g.cy = i.cy; g.d = i.d;
}
function leverDoigt(ev) {
  if (!doigts.delete(ev.pointerId) || doigts.size || !g) return;
  if (performance.now() - g.t0 < 300 && g.bouge < 12) {
    if (g.max === 2) envoyer({ t: 'clic', b: 'right' });
    if (g.max === 3) envoyer({ t: 'clic', b: 'middle' });
  }
  g = null;
}

// ------------------------------------------------------------------ barre de raccourcis
function bouton(texte, action, classe = '') {
  const b = el('button', { className: 'btn ' + classe, textContent: texte });
  b.onclick = () => action(b); return b;
}
function bascule(texte, touche) {
  return bouton(texte, b => {
    const bas = !S.tenues.has(touche);
    bas ? S.tenues.add(touche) : S.tenues.delete(touche);
    b.classList.toggle('on', bas);
    envoyer({ t: 'tenir', k: touche, bas });
  });
}
function construireBarre() {
  const b = $('#t-barre'); b.innerHTML = '';
  b.append(bouton('‹ Quitter', fermer));
  b.append(el('div', { className: 'titre-g', textContent: 'Raccourcis' }));
  for (const ligne of reglages.raccourcis.split('\n')) {
    const m = ligne.match(/^\s*(.+?)\s*=\s*(.+?)\s*$/); if (!m) continue;
    b.append(bouton(m[1], () => envoyer({ t: 'raccourci', k: m[2] })));
  }
  b.append(el('div', { className: 'titre-g', textContent: 'Maintenir' }));
  b.append(bascule('Espace (main)', 'space'), bascule('Ctrl', 'ctrl'), bascule('Maj', 'shift'), bascule('Alt', 'alt'));
  b.append(el('div', { className: 'titre-g', textContent: 'Stylet' }));
  b.append(bouton('Bout gomme', x => { S.gomme = !S.gomme; x.classList.toggle('on', S.gomme); envoyer({ t: 'gomme', on: S.gomme }); }));
  b.append(bouton('Clic droit', () => envoyer({ t: 'clic', b: 'right' })));
  b.append(el('div', { className: 'titre-g', textContent: 'Écran' }));
  b.append(bouton('Aperçu', x => {
    S.apercu = !S.apercu; x.classList.toggle('on', S.apercu);
    if (S.apercu) { S.attente = false; demanderImage(); } else { img.removeAttribute('src'); }
  }, S.apercu ? 'on' : ''));
  b.append(bouton('Écran suivant', () => {
    if (S.ecrans.length < 2) return toast('Un seul écran détecté');
    S.ecran = (S.ecran + 1) % S.ecrans.length; envoyer({ t: 'ecran', i: S.ecran }); disposer();
    reglages.ecran = cleEcran(S.ecrans[S.ecran]); sauverReglages(); // retenu pour la prochaine fois
    S.attente = false; demanderImage();
    toast(`${nomEcran(S.ecran)} — retenu`);
  }));
}
