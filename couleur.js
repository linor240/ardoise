// couleur.js — sélecteur de couleur pour l'ardoise (iPad)
// Modules ES simples, sans dépendance, sans build.
//
// API :
//   const s = creerSelecteur(conteneur, { couleur, surChange, surFin });
//   s.definir('#ff668a');  // change la couleur (sans appeler les callbacks)
//   s.valeur();            // -> '#rrggbb'
//   s.detruire();          // retire écouteurs et DOM
//
// La couleur est conservée en HSB en interne : amener la luminosité à 0
// puis la remonter ne fait donc pas perdre la teinte ni la saturation.

const ID_STYLE = 'couleur-css';

const TAILLE = 256;                 // côté du disque (px CSS)
const R_EXT = TAILLE / 2;           // rayon extérieur de l'anneau
const EPAISSEUR = 22;               // épaisseur de l'anneau
const R_INT = R_EXT - EPAISSEUR;    // rayon intérieur de l'anneau
const R_MILIEU = (R_EXT + R_INT) / 2;
const COTE = Math.floor((R_INT - 5) * Math.SQRT2); // côté du carré S/B
const CARRE_X = (TAILLE - COTE) / 2;
const CARRE_Y = (TAILLE - COTE) / 2;

const ENCRES = ['#1a1a1a', '#1f2a44', '#2563eb', '#d62839', '#1f8a4c', '#7c3aed', '#6b7280'];
const ARTISTE = [
  '#2b2d42', '#8d99ae', '#edf2f4', '#ef233c', '#ff6b6b', '#ff9f68', '#ffd166', '#f4e285',
  '#a7c957', '#6a994e', '#2a9d8f', '#52b6b0', '#4cc9f0', '#4895ef', '#4361ee', '#3f37c9',
  '#7209b7', '#b5179e', '#f72585', '#ff8fa3', '#8d5a3b', '#c08552', '#e6c9a8', '#5e4b56',
];

const CSS = `
.cs-racine{box-sizing:border-box;width:300px;max-width:100%;padding:12px;color:#f4f5f7;
  font:500 14px/1.25 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;
  -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;
  --cs-c:#1f2a44}
.cs-racine *,.cs-racine *::before,.cs-racine *::after{box-sizing:border-box}
.cs-racine button{font:inherit;color:inherit;margin:0;cursor:pointer;-webkit-appearance:none;appearance:none}
.cs-segments{display:flex;gap:2px;padding:3px;border-radius:12px;background:rgba(255,255,255,.06);
  border:1px solid rgba(255,255,255,.12)}
.cs-segments button{flex:1;min-height:32px;padding:0 8px;border:0;border-radius:9px;background:transparent;
  color:rgba(244,245,247,.6);font-weight:600;touch-action:manipulation}
.cs-segments button[aria-selected="true"]{background:#6b7cff;color:#fff}
.cs-segments.cs-petit{margin:0 0 12px}
.cs-panneau{margin-top:12px}
.cs-panneau[hidden]{display:none}
.cs-disque{position:relative;width:${TAILLE}px;height:${TAILLE}px;margin:0 auto;touch-action:none;cursor:crosshair}
.cs-disque canvas{position:absolute;display:block;pointer-events:none}
.cs-poignee{position:absolute;left:0;top:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;
  border:2px solid #fff;background:var(--cs-c);pointer-events:none;
  box-shadow:0 1px 4px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.25) inset;will-change:transform}
.cs-ligne{display:flex;align-items:center;gap:8px;min-height:34px}
.cs-lettre{width:14px;flex:none;text-align:center;font-weight:700;color:rgba(244,245,247,.6)}
.cs-valnum{width:46px;flex:none;text-align:right;font-variant-numeric:tabular-nums}
.cs-piste{position:relative;flex:1;height:32px}
.cs-fond{position:absolute;left:0;right:0;top:9px;height:14px;border-radius:7px;
  border:1px solid rgba(255,255,255,.12)}
.cs-curseur{-webkit-appearance:none;appearance:none;position:absolute;left:0;top:0;width:100%;height:32px;
  margin:0;padding:0;background:transparent;touch-action:pan-y;outline:none}
.cs-curseur::-webkit-slider-runnable-track{height:32px;background:transparent;border:0}
.cs-curseur::-moz-range-track{height:32px;background:transparent;border:0}
.cs-curseur::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:26px;height:26px;margin-top:3px;
  border-radius:50%;border:2px solid #fff;background:var(--cs-c);box-shadow:0 1px 4px rgba(0,0,0,.55)}
.cs-curseur::-moz-range-thumb{width:22px;height:22px;border-radius:50%;border:2px solid #fff;
  background:var(--cs-c);box-shadow:0 1px 4px rgba(0,0,0,.55)}
.cs-curseur:focus-visible::-webkit-slider-thumb{outline:2px solid #6b7cff;outline-offset:2px}
.cs-hexligne{display:flex;align-items:center;gap:10px;margin-top:8px}
.cs-hexligne label{color:rgba(244,245,247,.6);width:38px;flex:none}
.cs-hex{flex:1;min-width:0;height:36px;padding:0 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12);
  background:rgba(255,255,255,.06);color:#f4f5f7;font:600 15px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  text-transform:lowercase;outline:none;-webkit-user-select:text;user-select:text}
.cs-hex:focus{border-color:#6b7cff}
.cs-hex[aria-invalid="true"]{border-color:#ff5d6c}
.cs-titre{margin:2px 0 8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;
  color:rgba(244,245,247,.6)}
.cs-grille{display:grid;gap:6px;margin-bottom:14px}
.cs-grille.cs-g7{grid-template-columns:repeat(7,1fr)}
.cs-grille.cs-g8{grid-template-columns:repeat(8,1fr)}
.cs-pastille{min-width:32px;min-height:32px;aspect-ratio:1;padding:0;border-radius:12px;
  border:1px solid rgba(255,255,255,.12);touch-action:manipulation}
.cs-pastille[aria-pressed="true"]{outline:2px solid #fff;outline-offset:2px}
.cs-pied{display:flex;align-items:center;gap:12px;margin-top:12px;padding-top:12px;
  border-top:1px solid rgba(255,255,255,.12)}
.cs-compare{display:flex;flex:none;width:116px;height:36px;border-radius:12px;overflow:hidden;
  border:1px solid rgba(255,255,255,.12)}
.cs-ancien{flex:1;min-width:32px;border:0;padding:0;border-right:1px solid rgba(255,255,255,.12);touch-action:manipulation}
.cs-nouveau{flex:1}
.cs-hexaff{font:600 15px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.cs-aide{margin-left:auto;font-size:11px;color:rgba(244,245,247,.6);text-align:right}
`;

// ---------- Utilitaires couleur ----------
const borner = (x, a, b) => Math.min(b, Math.max(a, x));

const COMBOS = [
  (c, x) => [c, x, 0], (c, x) => [x, c, 0], (c, x) => [0, c, x],
  (c, x) => [0, x, c], (c, x) => [x, 0, c], (c, x) => [c, 0, x],
];

// h en degrés, s et v dans [0,1] -> [r,g,b] entiers 0..255
function hsbVersRgb(h, s, v) {
  const hp = ((((h % 360) + 360) % 360)) / 60;
  const i = Math.min(5, Math.floor(hp));
  const c = v * s;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = v - c;
  return COMBOS[i](c, x).map((t) => Math.round((t + m) * 255));
}

// Conserve h0/s0 quand la couleur est grise ou noire (teinte indéfinie)
function rgbVersHsb(r, g, b, h0, s0) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const v = max / 255;
  if (max === 0) return { h: h0, s: s0, v: 0 };
  const s = d / max;
  if (d === 0) return { h: h0, s: 0, v };
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, v };
}

const h2 = (n) => n.toString(16).padStart(2, '0');
const rgbVersHex = (r, g, b) => '#' + h2(r) + h2(g) + h2(b);
const rgbCss = (r, g, b) => `rgb(${r},${g},${b})`;

// Accepte #rgb, rgb, #rrggbb, rrggbb -> '#rrggbb' ou null
function analyserHex(txt) {
  if (typeof txt !== 'string') return null;
  let t = txt.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) t = t.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(t)) return null;
  return '#' + t.toLowerCase();
}
const hexVersRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Table teinte -> rgb pour dessiner l'anneau rapidement
const TABLE_TEINTE = Array.from({ length: 720 }, (_, i) => hsbVersRgb(i / 2, 1, 1));

function injecterStyle() {
  if (document.getElementById(ID_STYLE)) return;
  const s = document.createElement('style');
  s.id = ID_STYLE;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function el(tag, classe, attrs) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

// ---------- Sélecteur ----------
export function creerSelecteur(conteneur, { couleur = '#1f2a44', surChange, surFin } = {}) {
  injecterStyle();

  const ecouteurs = [];
  const ecouter = (cible, type, fn, opts) => {
    cible.addEventListener(type, fn, opts);
    ecouteurs.push([cible, type, fn, opts]);
  };

  // --- État (HSB) ---
  const depart = analyserHex(couleur) || '#1f2a44';
  const etat = rgbVersHsb(...hexVersRgb(depart), 0, 0);
  let ancien = depart;
  let modeValeurs = 'hsb';
  let sourceHex = false;     // vrai quand le champ hex est la source du changement
  let curseurActif = -1;     // index du curseur en cours de glissement
  let teinteDessinee = -1;
  let rafId = 0;
  let detruit = false;

  const rgb = () => hsbVersRgb(etat.h, etat.s, etat.v);
  const hex = () => rgbVersHex(...rgb());

  // --- DOM ---
  const racine = el('div', 'cs-racine');

  // Onglets
  const onglets = el('div', 'cs-segments', { role: 'tablist' });
  const NOMS = [['disque', 'Disque'], ['valeurs', 'Valeurs'], ['palettes', 'Palettes']];
  const boutonsOnglets = {};
  const panneaux = {};
  for (const [id, nom] of NOMS) {
    const b = el('button', '', { type: 'button', role: 'tab', 'aria-selected': 'false' });
    b.textContent = nom;
    boutonsOnglets[id] = b;
    onglets.appendChild(b);
    ecouter(b, 'click', () => choisirOnglet(id));
    panneaux[id] = el('div', 'cs-panneau', { role: 'tabpanel' });
  }
  racine.appendChild(onglets);

  // Disque
  const disque = el('div', 'cs-disque');
  const cAnneau = el('canvas');
  const cCarre = el('canvas');
  cAnneau.style.cssText = `left:0;top:0;width:${TAILLE}px;height:${TAILLE}px`;
  cCarre.style.cssText = `left:${CARRE_X}px;top:${CARRE_Y}px;width:${COTE}px;height:${COTE}px;border-radius:8px`;
  const poigneeTeinte = el('div', 'cs-poignee');
  const poigneeSB = el('div', 'cs-poignee');
  disque.append(cAnneau, cCarre, poigneeTeinte, poigneeSB);
  panneaux.disque.appendChild(disque);

  // Valeurs
  const sousBasc = el('div', 'cs-segments cs-petit', { role: 'tablist' });
  const boutonsMode = {};
  for (const [id, nom] of [['hsb', 'HSB'], ['rgb', 'RGB']]) {
    const b = el('button', '', { type: 'button', role: 'tab', 'aria-selected': 'false' });
    b.textContent = nom;
    boutonsMode[id] = b;
    sousBasc.appendChild(b);
    ecouter(b, 'click', () => { modeValeurs = id; majModeValeurs(); planifier(); });
  }
  panneaux.valeurs.appendChild(sousBasc);

  const lignes = [0, 1, 2].map((i) => {
    const ligne = el('div', 'cs-ligne');
    const lettre = el('span', 'cs-lettre');
    const piste = el('div', 'cs-piste');
    const fond = el('div', 'cs-fond');
    const input = el('input', 'cs-curseur', { type: 'range', min: '0', max: '100', step: '1', value: '0' });
    const num = el('span', 'cs-valnum');
    piste.append(fond, input);
    ligne.append(lettre, piste, num);
    panneaux.valeurs.appendChild(ligne);
    ecouter(input, 'pointerdown', () => { curseurActif = i; });
    const fin = () => { curseurActif = -1; };
    ecouter(input, 'pointerup', fin);
    ecouter(input, 'pointercancel', fin);
    ecouter(input, 'input', () => surCurseur(i, Number(input.value)));
    ecouter(input, 'change', () => { curseurActif = -1; terminer(); });
    return { lettre, fond, input, num };
  });

  const ligneHex = el('div', 'cs-hexligne');
  const etiqHex = el('label');
  etiqHex.textContent = 'Hex';
  etiqHex.htmlFor = 'cs-hex-' + Math.random().toString(36).slice(2, 8);
  const champHex = el('input', 'cs-hex', {
    type: 'text', inputmode: 'text', maxlength: '7', autocomplete: 'off', autocapitalize: 'off',
    spellcheck: 'false', 'aria-label': 'Valeur hexadécimale',
  });
  champHex.id = etiqHex.htmlFor;
  ligneHex.append(etiqHex, champHex);
  panneaux.valeurs.appendChild(ligneHex);

  ecouter(champHex, 'input', () => {
    const brut = champHex.value.trim().replace(/^#/, '');
    const h = analyserHex(champHex.value);
    champHex.setAttribute('aria-invalid', h || brut === '' ? 'false' : (/^[0-9a-f]{0,6}$/i.test(brut) && brut.length < 6 ? 'false' : 'true'));
    // Application en direct seulement pour 6 chiffres (évite les 3 chiffres intermédiaires)
    if (h && brut.length === 6) {
      appliquerHex(h);
      sourceHex = true;
      notifier();
    }
  });
  ecouter(champHex, 'change', () => {
    const h = analyserHex(champHex.value);
    if (h) {
      appliquerHex(h);
      sourceHex = false;
      champHex.setAttribute('aria-invalid', 'false');
      planifier();
      surChange && surChange(hex());
      terminer();
    } else {
      sourceHex = false;
      champHex.setAttribute('aria-invalid', 'false');
      planifier(); // revient à la valeur courante
    }
  });
  ecouter(champHex, 'keydown', (e) => { if (e.key === 'Enter') champHex.blur(); });
  ecouter(champHex, 'blur', () => { sourceHex = false; champHex.setAttribute('aria-invalid', 'false'); planifier(); });

  // Palettes
  const pastilles = [];
  function groupe(titre, liste, classeGrille) {
    const t = el('div', 'cs-titre');
    t.textContent = titre;
    const g = el('div', 'cs-grille ' + classeGrille);
    for (const h of liste) {
      const b = el('button', 'cs-pastille', { type: 'button', 'aria-label': h, 'aria-pressed': 'false', title: h });
      b.style.background = h;
      b.dataset.hex = h;
      pastilles.push(b);
      g.appendChild(b);
      ecouter(b, 'click', () => {
        appliquerHex(h);
        planifier();
        surChange && surChange(hex());
        surFin && surFin(hex());
      });
    }
    panneaux.palettes.append(t, g);
  }
  groupe('Encres', ENCRES, 'cs-g7');
  groupe('Artiste', ARTISTE, 'cs-g8');

  for (const [id] of NOMS) racine.appendChild(panneaux[id]);

  // Pied : comparaison + hex
  const pied = el('div', 'cs-pied');
  const compare = el('div', 'cs-compare');
  const boutonAncien = el('button', 'cs-ancien', { type: 'button', 'aria-label': 'Restaurer la couleur précédente', title: 'Restaurer la couleur précédente' });
  const blocNouveau = el('div', 'cs-nouveau');
  compare.append(boutonAncien, blocNouveau);
  const affHex = el('span', 'cs-hexaff');
  pied.append(compare, affHex);
  racine.appendChild(pied);
  ecouter(boutonAncien, 'click', () => {
    appliquerHex(ancien);
    planifier();
    surChange && surChange(hex());
    surFin && surFin(hex());
  });

  conteneur.appendChild(racine);

  // --- Logique ---
  function appliquerHex(h) {
    const [r, g, b] = hexVersRgb(h);
    Object.assign(etat, rgbVersHsb(r, g, b, etat.h, etat.s));
  }

  function choisirOnglet(id) {
    for (const [k] of NOMS) {
      const actif = k === id;
      boutonsOnglets[k].setAttribute('aria-selected', String(actif));
      panneaux[k].hidden = !actif;
    }
  }

  function majModeValeurs() {
    for (const k in boutonsMode) boutonsMode[k].setAttribute('aria-selected', String(k === modeValeurs));
    const lettres = modeValeurs === 'hsb' ? ['T', 'S', 'B'] : ['R', 'G', 'B'];
    const maxs = modeValeurs === 'hsb' ? [360, 100, 100] : [255, 255, 255];
    lignes.forEach((l, i) => {
      l.lettre.textContent = lettres[i];
      l.input.max = String(maxs[i]);
      const noms = modeValeurs === 'rgb' ? ['Rouge', 'Vert', 'Bleu'] : ['Teinte', 'Saturation', 'Luminosité'];
      l.input.setAttribute('aria-label', noms[i]);
    });
  }

  function surCurseur(i, v) {
    if (modeValeurs === 'hsb') {
      if (i === 0) etat.h = v === 360 ? 359.999 : v;
      else if (i === 1) etat.s = v / 100;
      else etat.v = v / 100;
    } else {
      const c = rgb();
      c[i] = v;
      Object.assign(etat, rgbVersHsb(c[0], c[1], c[2], etat.h, etat.s));
    }
    notifier();
  }

  function notifier() {
    planifier();
    surChange && surChange(hex());
  }

  function terminer() {
    surFin && surFin(hex());
  }

  function planifier() {
    if (rafId || detruit) return;
    rafId = requestAnimationFrame(() => { rafId = 0; rendre(); });
  }

  // --- Dessin ---
  const dpr = () => Math.max(1, window.devicePixelRatio || 1);

  function dessinerAnneau() {
    const k = dpr();
    const N = Math.round(TAILLE * k);
    cAnneau.width = N;
    cAnneau.height = N;
    const ctx = cAnneau.getContext('2d');
    const img = ctx.createImageData(N, N);
    const d = img.data;
    const c = N / 2, Re = R_EXT * k, Ri = R_INT * k;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = x + 0.5 - c, dy = y + 0.5 - c;
        const dist = Math.hypot(dx, dy);
        const a = borner(Re - dist + 0.5, 0, 1) * borner(dist - Ri + 0.5, 0, 1);
        if (a <= 0) continue;
        let ang = Math.atan2(dy, dx) * 180 / Math.PI;
        if (ang < 0) ang += 360;
        const col = TABLE_TEINTE[Math.min(719, Math.floor(ang * 2))];
        const p = (y * N + x) * 4;
        d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function dessinerCarre() {
    const k = dpr();
    const N = Math.round(COTE * k);
    cCarre.width = N;
    cCarre.height = N;
    const ctx = cCarre.getContext('2d');
    const [r, g, b] = hsbVersRgb(etat.h, 1, 1);
    const gh = ctx.createLinearGradient(0, 0, N, 0);
    gh.addColorStop(0, '#fff');
    gh.addColorStop(1, rgbCss(r, g, b));
    ctx.fillStyle = gh;
    ctx.fillRect(0, 0, N, N);
    const gv = ctx.createLinearGradient(0, 0, 0, N);
    gv.addColorStop(0, 'rgba(0,0,0,0)');
    gv.addColorStop(1, '#000');
    ctx.fillStyle = gv;
    ctx.fillRect(0, 0, N, N);
    teinteDessinee = etat.h;
  }

  function rendre() {
    if (detruit) return;
    const [r, g, b] = rgb();
    const h = rgbVersHex(r, g, b);
    racine.style.setProperty('--cs-c', h);

    // Poignées
    const a = etat.h * Math.PI / 180;
    const cx = TAILLE / 2 + R_MILIEU * Math.cos(a);
    const cy = TAILLE / 2 + R_MILIEU * Math.sin(a);
    poigneeTeinte.style.transform = `translate(${cx}px,${cy}px)`;
    poigneeSB.style.transform = `translate(${CARRE_X + etat.s * COTE}px,${CARRE_Y + (1 - etat.v) * COTE}px)`;
    if (teinteDessinee !== etat.h) dessinerCarre();

    // Curseurs
    let vals, maxs, fonds, texte;
    if (modeValeurs === 'hsb') {
      vals = [etat.h, etat.s * 100, etat.v * 100].map(Math.round);
      const stops = [0, 60, 120, 180, 240, 300, 360].map((d) => rgbCss(...hsbVersRgb(d, 1, 1)));
      fonds = [
        `linear-gradient(to right,${stops.join(',')})`,
        `linear-gradient(to right,${rgbCss(...hsbVersRgb(etat.h, 0, etat.v))},${rgbCss(...hsbVersRgb(etat.h, 1, etat.v))})`,
        `linear-gradient(to right,#000,${rgbCss(...hsbVersRgb(etat.h, etat.s, 1))})`,
      ];
      texte = [vals[0] + '°', vals[1] + '%', vals[2] + '%'];
    } else {
      vals = [r, g, b];
      fonds = [
        `linear-gradient(to right,${rgbCss(0, g, b)},${rgbCss(255, g, b)})`,
        `linear-gradient(to right,${rgbCss(r, 0, b)},${rgbCss(r, 255, b)})`,
        `linear-gradient(to right,${rgbCss(r, g, 0)},${rgbCss(r, g, 255)})`,
      ];
      texte = vals.map(String);
    }
    lignes.forEach((l, i) => {
      l.fond.style.background = fonds[i];
      l.num.textContent = texte[i];
      if (i !== curseurActif) l.input.value = String(vals[i]);
    });

    // Hex
    if (!sourceHex) champHex.value = h;
    affHex.textContent = h;

    // Pied
    boutonAncien.style.background = ancien;
    blocNouveau.style.background = h;

    // Palettes
    for (const p of pastilles) p.setAttribute('aria-pressed', String(p.dataset.hex === h));
  }

  // --- Interaction du disque (Pointer Events) ---
  let pointeurId = null;
  let cible = null; // 'teinte' | 'sb'

  function position(e) {
    const rc = disque.getBoundingClientRect();
    return [(e.clientX - rc.left) * TAILLE / (rc.width || TAILLE), (e.clientY - rc.top) * TAILLE / (rc.height || TAILLE)];
  }

  function majDisque(e) {
    const [x, y] = position(e);
    if (cible === 'teinte') {
      let ang = Math.atan2(y - TAILLE / 2, x - TAILLE / 2) * 180 / Math.PI;
      etat.h = (ang + 360) % 360;
    } else {
      etat.s = borner((x - CARRE_X) / COTE, 0, 1);
      etat.v = 1 - borner((y - CARRE_Y) / COTE, 0, 1);
    }
    notifier();
  }

  ecouter(disque, 'pointerdown', (e) => {
    if (pointeurId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = position(e);
    const dist = Math.hypot(x - TAILLE / 2, y - TAILLE / 2);
    const dansCarre = x >= CARRE_X - 6 && x <= CARRE_X + COTE + 6 && y >= CARRE_Y - 6 && y <= CARRE_Y + COTE + 6;
    if (dansCarre && dist < R_INT - 1) cible = 'sb';
    else if (dist >= R_INT - 4 && dist <= R_EXT + 6) cible = 'teinte';
    else return;
    pointeurId = e.pointerId;
    try { disque.setPointerCapture(e.pointerId); } catch (_) { /* pointeur déjà relâché */ }
    e.preventDefault();
    majDisque(e);
  });
  ecouter(disque, 'pointermove', (e) => {
    if (e.pointerId !== pointeurId) return;
    e.preventDefault();
    majDisque(e);
  });
  const finDisque = (e) => {
    if (e.pointerId !== pointeurId) return;
    pointeurId = null;
    cible = null;
    try { disque.releasePointerCapture(e.pointerId); } catch (_) { /* déjà libéré */ }
    terminer();
  };
  ecouter(disque, 'pointerup', finDisque);
  ecouter(disque, 'pointercancel', finDisque);

  // --- Initialisation ---
  dessinerAnneau();
  majModeValeurs();
  choisirOnglet('disque');
  rendre();

  return {
    definir(h) {
      const v = analyserHex(h);
      if (!v || detruit) return;
      appliquerHex(v);
      sourceHex = false;
      rendre(); // immédiat : les poignées sont à jour dès le retour
    },
    valeur() { return hex(); },
    detruire() {
      if (detruit) return;
      detruit = true;
      if (rafId) cancelAnimationFrame(rafId);
      for (const [c, t, f, o] of ecouteurs) c.removeEventListener(t, f, o);
      ecouteurs.length = 0;
      racine.remove();
    },
  };
}
