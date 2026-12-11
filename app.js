// Bibliothèque : liste des carnets et dessins, création, réglages.
import { $, el, cle, toast, modale, reglages, sauverReglages, montrer, RACCOURCIS_DEFAUT } from './commun.js';
import { ouvrir, nouvellePage, poserIcones } from './editeur.js';
import { ico } from './icones.js';
import { ouvrirTablette } from './tablette.js';
import * as stock from './stockage.js';
import * as synchro from './synchro.js';

let docs = [];

const FORMATS = {
  portrait: [2048, 2732, 'Portrait iPad (2048 × 2732)'],
  paysage: [2732, 2048, 'Paysage iPad (2732 × 2048)'],
  carre: [2048, 2048, 'Carré (2048 × 2048)'],
  a4: [2480, 3508, 'A4 300 dpi (2480 × 3508)'],
  hd: [1920, 1080, 'Écran 16:9 (1920 × 1080)'],
};

async function charger() {
  if (!stock.AUTONOME && !cle() && !['127.0.0.1', 'localhost'].includes(location.hostname)) {
    $('#liste').innerHTML = `<div class="vide">Ouvre l'adresse affichée par le serveur sur ton PC<br>(elle contient <b>?k=…</b>, la clé d'accès).</div>`;
    return;
  }
  try { docs = await stock.liste(); afficher(); }
  catch (e) { $('#liste').innerHTML = `<div class="vide">PC injoignable (${e.message}).<br>Ouvre Ardoise sur le PC, même Wi-Fi que l'iPad.</div>`; }
}

function afficher() {
  const q = $('#recherche').value.trim().toLowerCase();
  const l = $('#liste'); l.innerHTML = '';
  const vus = docs.filter(d => !q || (d.titre + ' ' + (d.classeur || '')).toLowerCase().includes(q));
  if (!vus.length) {
    l.innerHTML = `<div class="vide">${docs.length ? 'Aucun résultat.' : 'Rien pour l\'instant.<br>Crée un carnet de <b>Notes</b> ou un <b>Dessin</b>.'}</div>`;
    return;
  }
  const groupes = new Map();
  for (const d of vus) {
    const k = d.classeur || (d.genre === 'dessin' ? 'Dessins' : 'Sans classeur');
    if (!groupes.has(k)) groupes.set(k, []);
    groupes.get(k).push(d);
  }
  for (const [nom, liste] of [...groupes].sort((a, b) => a[0].localeCompare(b[0], 'fr'))) {
    l.append(el('div', { className: 'ch', textContent: nom }));
    const g = el('div', { className: 'grille' });
    for (const d of liste) g.append(carte(d));
    l.append(g);
  }
}

function carte(d) {
  const v = el('div', { className: 'vignette' + (d.w > d.h ? ' paysage' : '') });
  stock.miniature(d).then(u => { if (u) v.style.backgroundImage = `url("${u}")`; });
  const date = new Date(d.modifie * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const menu = el('button', { className: 'menu', title: 'Renommer, classer, supprimer', innerHTML: ico('actions') });
  const c = el('div', { className: 'carte verre' }, v,
    el('span', { className: 'genre', innerHTML: d.genre === 'notes' ? `${ico('notes')}${d.pages} p.` : ico('dessin') }), menu,
    el('div', { className: 'infos' }, el('div', { className: 'nom', textContent: d.titre }), el('div', { className: 'date', textContent: date })));
  c.onclick = () => ouvrirDoc(d);
  menu.onclick = async e => {
    e.stopPropagation();
    const r = await modale(d.titre, [
      { nom: 'titre', label: 'Titre', valeur: d.titre },
      { nom: 'classeur', label: 'Classeur / matière', valeur: d.classeur || '', liste: classeurs() },
      { nom: 'suppr', label: 'Supprimer (le PC en garde une copie dans Documents\\Ardoise\\corbeille)', type: 'checkbox' }]);
    if (!r) return;
    try {
      if (r.suppr) { await stock.supprimer(d.id); toast('Supprimé'); }
      else {
        const doc = await stock.lire(d.id);
        await stock.ecrire({ ...d, titre: r.titre || d.titre, classeur: r.classeur.trim() }, doc);
      }
      charger();
    } catch (err) { toast('Erreur : ' + err.message); }
  };
  return c;
}

const classeurs = () => [...new Set(docs.map(d => d.classeur).filter(Boolean))].sort();

async function ouvrirDoc(meta) {
  try {
    const doc = await stock.lire(meta.id);
    synchro.marquerOuvert(meta.id);
    ouvrir({ ...meta }, doc, retour);
  } catch (e) { toast('Ouverture impossible : ' + e.message); }
}

async function creer(genre) {
  const champs = [
    { nom: 'titre', label: 'Titre', valeur: genre === 'notes' ? 'Cours du ' + new Date().toLocaleDateString('fr-FR') : 'Dessin' },
    { nom: 'classeur', label: genre === 'notes' ? 'Classeur / matière' : 'Dossier (facultatif)', valeur: '', liste: classeurs() },
  ];
  if (genre === 'notes') champs.push({ nom: 'papier', label: 'Papier', type: 'select', valeur: 'seyes',
    options: [['seyes', 'Seyès (grands carreaux)'], ['carreaux', 'Petits carreaux 5 mm'], ['lignes', 'Lignes'], ['points', 'Points'], ['blanc', 'Blanc']] });
  else champs.push({ nom: 'format', label: 'Format de la toile', type: 'select', valeur: 'portrait',
    options: Object.entries(FORMATS).map(([k, v]) => [k, v[2]]) });
  const r = await modale(genre === 'notes' ? 'Nouveau carnet' : 'Nouveau dessin', champs);
  if (!r) return;
  const [w, h] = genre === 'notes' ? [1240, 1754] : FORMATS[r.format];
  const doc = { v: 1, genre, w, h, papier: r.papier || 'blanc', fond: '#ffffff', pages: [nouvellePage()] };
  const meta = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    titre: r.titre || 'Sans titre', classeur: r.classeur.trim(), genre };
  try {
    Object.assign(meta, await stock.ecrire({ ...meta, pages: 1, w, h }, doc));
    synchro.marquerOuvert(meta.id);
    ouvrir(meta, doc, retour);
  } catch (e) { toast('Création impossible : ' + e.message); }
}

function retour() {
  const id = synchro.ouvert; synchro.marquerOuvert(null);
  montrer('biblio'); charger();
  if (id) synchro.pousser(id);
}

// Sur le PC (fenêtre de l'appli) : pas de mode tablette, retour à l'accueil PC à la place.
const SUR_PC = ['127.0.0.1', 'localhost'].includes(location.hostname);
if (SUR_PC) { $('#b-tablette').innerHTML = ico('retour') + 'Accueil PC'; $('#b-tablette').className = 'btn ic'; }
$('#b-date').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
$('#b-nouv-notes').onclick = () => creer('notes');
$('#b-nouv-dessin').onclick = () => creer('dessin');
$('#b-tablette').onclick = () => {
  if (SUR_PC) return location.href = '/pc';
  if (!stock.AUTONOME) return ouvrirTablette(retour);
  // Site en ligne (https) : le mode tablette passe par la page du PC, sur le même Wi-Fi que lui.
  const pc = synchro.adressePC();
  if (!pc) return toast('Appaire d\'abord l\'iPad : scanne le QR code de l\'appli Ardoise sur le PC.', 5000);
  location.href = `http://${pc}/?k=${encodeURIComponent(cle())}&retour=${encodeURIComponent(location.href.split('#')[0])}#tablette`;
};
// Arrivée depuis le site en ligne pour le mode tablette : on l'ouvre directement, « Quitter » y ramène.
const retourSite = new URLSearchParams(location.search).get('retour');
if (!stock.AUTONOME && location.hash === '#tablette') {
  history.replaceState(null, '', location.pathname + (retourSite ? '?retour=' + encodeURIComponent(retourSite) : ''));
  ouvrirTablette(() => retourSite && /^https:\/\//.test(retourSite) ? location.href = retourSite : retour());
}
$('#recherche').oninput = afficher;
$('#b-reglages').onclick = async () => {
  const r = await modale('Réglages', [
    { nom: 'courbe', label: 'Pression du Pencil', type: 'range', min: 0.4, max: 2.5, step: 0.05, valeur: reglages.courbe,
      aide: 'À gauche : traits épais même en appuyant peu. À droite : il faut appuyer fort.' },
    { nom: 'doigt', label: 'Dessiner au doigt (sinon le doigt déplace et zoome)', type: 'checkbox', valeur: reglages.doigt },
    { nom: 'raccourcis', label: 'Raccourcis du mode tablette (Nom = touches)', type: 'textarea', valeur: reglages.raccourcis,
      aide: 'Ex. « Calque + = ctrl+shift+n ». Touches : ctrl, shift, alt, space, tab, enter, esc, suppr, f1…f12, lettres, [ ].' },
    ...(stock.AUTONOME ? [{ nom: 'secret', label: 'Code d\'appairage avec le PC', valeur: synchro.secret(),
      aide: 'Rempli tout seul en scannant le QR code de l\'appli PC. Vide = plus de synchro (les carnets restent sur l\'iPad).' }] : []),
  ]);
  if (!r) return;
  if (stock.AUTONOME && r.secret.trim().toLowerCase() !== synchro.secret()) {
    const s = r.secret.replace(/[^0-9a-f]/gi, '').toLowerCase();
    if (s && s.length !== 32) return toast('Le code doit faire 32 caractères (0-9, a-f)');
    if (s) { localStorage.setItem('ardoise-secret', s); synchro.synchroniser(); } else synchro.oublier();
  }
  Object.assign(reglages, { courbe: r.courbe, doigt: r.doigt, raccourcis: r.raccourcis.trim() || RACCOURCIS_DEFAUT });
  sauverReglages(); toast('Réglages enregistrés');
};

// ------------------------------------------------------------------ site en ligne : hors ligne + synchro
if (stock.AUTONOME) {
  if (synchro.lireAppairage()) toast('iPad appairé avec le PC ✓ — synchronisation…', 4000);
  // QR scanné alors que le site était déjà ouvert : seule l'ancre change, la page ne se recharge pas
  window.addEventListener('hashchange', () => {
    if (synchro.lireAppairage()) { toast('iPad appairé avec le PC ✓ — synchronisation…', 4000); synchro.synchroniser(); }
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const pastille = el('button', { className: 'btn synchro', title: 'Synchroniser maintenant' });
  $('#biblio .barre .espace').after(pastille);
  pastille.onclick = () => synchro.synchroniser();
  const ilya = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`; };
  synchro.surEtat(e => {
    pastille.className = 'btn synchro st ' + (!e.appaire ? '' : e.erreur ? 'warn' : 'ok');
    pastille.textContent = !e.appaire ? 'Non appairé' : e.enCours ? 'Synchro…'
      : e.erreur ? (e.erreur === 'hors ligne' ? 'Hors ligne' : 'Synchro en pause') : e.derniere ? `PC · ${ilya(e.derniere)}` : 'PC';
    pastille.title = e.erreur ? 'Les carnets sont sur l\'iPad et partiront au PC dès que possible (' + e.erreur + ')' : 'Synchroniser maintenant';
  });
  window.addEventListener('ardoise-recu', () => { if (!$('#biblio').classList.contains('cache')) charger(); });
  synchro.demarrer();
}

poserIcones(document);
charger();
