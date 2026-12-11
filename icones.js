// Ardoise : jeu d'icônes SVG maison (24×24, trait 1.75, extrémités arrondies).
// Tout est dessiné avec currentColor : la couleur vient du CSS (.ico { color: … }).
// Aucun emoji, aucune dépendance.

const NS = 'http://www.w3.org/2000/svg';

// Enveloppe commune : style de trait partagé par toutes les icônes.
const G = (contenu) =>
  `<g fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${contenu}</g>`;

// Petite étincelle à 4 branches (clin d'œil au logo), pleine.
const etincelle = (x, y, r) => {
  const c = r * 0.3;
  return `<path fill="currentColor" stroke-width="1" d="M${x} ${y - r}L${x + c} ${y - c}L${x + r} ${y}L${x + c} ${y + c}L${x} ${y + r}L${x - c} ${y + c}L${x - r} ${y}L${x - c} ${y - c}Z"/>`;
};

// Petit point plein.
const point = (x, y, r = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;

// Feuille avec coin plié (base de page / pagePlus / pdf).
const FEUILLE = 'M6.5 3.5h7.5l4.5 4.5v11.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1z';
const PLI = 'M14 3.5V8h4.5';

// Œil (base de oeil / oeilBarre).
const OEIL = 'M2.8 12C5 7.5 8.3 5.5 12 5.5s7 2 9.2 6.5c-2.2 4.5-5.5 6.5-9.2 6.5S5 16.5 2.8 12z';

export const ICONES = {
  // ---------- Navigation et actions ----------
  galerie: G(
    '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/>' +
    '<rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  retour: G('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  actions: G(
    '<path d="M4 6h3M11 6h9M4 12h8M17 12h3M4 18h2M10 18h10"/>' +
    '<circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>'),
  reglages: G(
    '<circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.2"/>' +
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M12 3.4v2.4" transform="rotate(${a} 12 12)"/>`).join('')),
  plus: G('<path d="M12 5v14M5 12h14"/>'),
  moins: G('<path d="M5 12h14"/>'),
  fermer: G('<path d="M6 6l12 12M18 6L6 18"/>'),
  ok: G('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  chevronH: G('<path d="M6 14.5l6-6 6 6"/>'),
  chevronB: G('<path d="M6 9.5l6 6 6-6"/>'),
  annuler: G('<path d="M8.5 5.5L4.5 9.5l4 4M4.5 9.5H14a5 5 0 0 1 0 10H9"/>'),
  refaire: G('<path d="M15.5 5.5l4 4-4 4M19.5 9.5H10a5 5 0 0 0 0 10h5"/>'),
  partager: G(
    '<path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v7A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/>' +
    '<path d="M12 15V4M8.5 7.5L12 4l3.5 3.5"/>'),
  image: G(
    '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10.2" r="1.5"/>' +
    '<path d="M4 16.5l5-4.5 4 3.5 2.5-2 4.5 3.7"/>'),
  pdf: G(`<path d="${FEUILLE}"/><path d="${PLI}"/><path d="M12 11.5v5M9.8 14.5l2.2 2.2 2.2-2.2"/>`),
  recentrer: G(
    '<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/>' +
    point(12, 12, 1.6)),
  rotation: G('<path d="M18.1 8.5A7 7 0 1 0 18.6 14.4"/><path d="M18 4.5v4h-4"/>'),
  page: G(`<path d="${FEUILLE}"/><path d="${PLI}"/>`),
  pagePlus: G(`<path d="${FEUILLE}"/><path d="${PLI}"/><path d="M12 11v6M9 14h6"/>`),
  corbeille: G(
    '<path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2"/>' +
    '<path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6"/>'),
  renommer: G('<path d="M15 5.5l3.5 3.5L9 18.5l-4 1 1-4z"/><path d="M13 7.5l3.5 3.5"/><path d="M13 20.5h7"/>'),
  tablette: G(
    '<rect x="3.5" y="3.5" width="13" height="17" rx="2.5"/><path d="M9 17.5h2"/>' +
    '<path d="M18.8 5l2 1-4.2 8.7-2 .9.2-2.2z"/>'),
  synchro: G(
    '<path d="M5 12a7 7 0 0 1 12-4.9"/><path d="M17.5 4v3.5H14"/>' +
    '<path d="M19 12a7 7 0 0 1-12 4.9"/><path d="M6.5 20v-3.5H10"/>'),
  notes: G(
    '<rect x="6" y="3.5" width="12.5" height="17" rx="2"/><path d="M3.5 7.5h4M3.5 12h4M3.5 16.5h4"/>' +
    '<path d="M11 8h4.5M11 12h4.5"/>'),
  dessin: G(
    '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.8-1.7 0-1.3-1-1.6-1-2.8 0-1 .8-1.7 1.9-1.7H17a3.5 3.5 0 0 0 3.5-3.5C20.5 6.5 16.7 3.5 12 3.5z"/>' +
    point(7.5, 11.2) + point(9.8, 7.4) + point(14.2, 7.4)),
  doigt: G(
    '<path d="M10 14V6.2a1.6 1.6 0 0 1 3.2 0V12"/><path d="M13.2 12v-.8a1.5 1.5 0 0 1 3 0V12"/>' +
    '<path d="M16.2 12v-.3a1.5 1.5 0 0 1 3 0V16a5 5 0 0 1-5 5h-1.5a5 5 0 0 1-4-2L6 15.6a1.5 1.5 0 0 1 2.3-1.9L10 15"/>' +
    '<path d="M6.6 4.2a4 4 0 0 0 0 4.6M16.8 4.2a4 4 0 0 1 0 0"/>'),
  grille: G(
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/>'),

  // ---------- Outils ----------
  pinceaux: G(
    '<path d="M6 12h12v6a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6 18z"/>' +
    '<path d="M9.5 12L8.2 6M14.5 12l1.8-6.5"/>' + point(8, 4.8, 1.4) + point(16.6, 4.3, 1.4) +
    etincelle(12.2, 5.2, 2.2)),
  gomme: G(
    '<path d="M8.5 19.5L4.6 15.6a1.8 1.8 0 0 1 0-2.5l8.2-8.2a1.8 1.8 0 0 1 2.5 0l4.1 4.1a1.8 1.8 0 0 1 0 2.5l-6.9 7.5"/>' +
    '<path d="M8.5 19.5h12M9.2 8.5l6.8 6.8"/>'),
  pipette: G(
    '<path d="M16 3.5a2.1 2.1 0 0 1 3 0l1.5 1.5a2.1 2.1 0 0 1 0 3l-2 2-4.5-4.5z"/>' +
    '<path d="M13 6.5l4.5 4.5M14 8l-8 8-1 4 4-1 8-8"/>'),
  remplir: G(
    '<path d="M4.8 12.3l6.7-6.8 7 7-6.7 6.7a1.5 1.5 0 0 1-2.1 0L4.8 14.4a1.5 1.5 0 0 1 0-2.1z"/>' +
    '<path d="M9.5 7.5L8 5.5a3 3 0 0 1 4.4-2"/><path d="M5.5 11.5h12"/>' +
    '<path d="M20 15c1 1.4 1.5 2.3 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.6 1.5-3z"/>'),
  calques: G(
    '<path d="M12 3.5l8.5 4.3-8.5 4.4-8.5-4.4z"/><path d="M3.5 12l8.5 4.3 8.5-4.3M3.5 16l8.5 4.3 8.5-4.3"/>'),
  couleur: G('<circle cx="12" cy="12" r="8"/>'),
  forme: G('<circle cx="9.5" cy="9.5" r="5.5"/><path d="M14 20.5l6.5-6.5"/>'),
  // Lasso : boucle fermée en pointillés + petit nœud et queue.
  lasso: G(
    '<path d="M12 4.5c4.7 0 8 2.2 8 5s-3.3 5-8 5-8-2.2-8-5 3.3-5 8-5z" stroke-dasharray="2.6 3"/>' +
    '<path d="M9.5 14.2c-.5 2-1.2 3.4-2.5 4.4" />' + point(6.6, 19.6, 1.3)),
  // Ligne droite : trait diagonal avec un point à chaque bout.
  ligne: G('<path d="M7.2 16.8L16.8 7.2"/>' + point(5.5, 18.5, 1.8) + point(18.5, 5.5, 1.8)),

  // ---------- Calques ----------
  oeil: G(`<path d="${OEIL}"/><circle cx="12" cy="12" r="2.8"/>`),
  oeilBarre: G(`<path d="${OEIL}"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20L20 4"/>`),
  cadenas: G(
    '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>' + point(12, 15.5, 1.2)),
  cadenasOuvert: G(
    '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.5-1.9"/>' + point(12, 15.5, 1.2)),
  dupliquer: G(
    '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/>' +
    '<path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>'),
  fusionner: G(
    '<path d="M12 3.5v7M9 8l3 3 3-3"/><path d="M12 12.8l8.5 4.1L12 21l-8.5-4.1z"/>'),
  fusion: G('<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>'),
  opacite: G('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'),

  // ---------- Pinceaux ----------
  stylo: G(
    '<g transform="rotate(40 12 12)"><path d="M10.2 3.5h3.6a.7.7 0 0 1 .7.7V13L12 20.5 9.5 13V4.2a.7.7 0 0 1 .7-.7z"/>' +
    '<path d="M12 20.5v-7M9.5 7h5"/></g>' + point(12, 11.8, 1)),
  crayon: G(
    '<g transform="rotate(40 12 12)"><path d="M9.5 4.7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V15L12 20.5 9.5 15z"/>' +
    '<path d="M9.5 7h5M9.5 15h5"/></g>'),
  feutre: G(
    '<g transform="rotate(40 12 12)"><path d="M8.5 10.5h7v9a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1z"/>' +
    '<path d="M9.7 10.5L10.7 5h2.6l1 5.5M12 5V3"/><path d="M10.5 15h3"/></g>'),
  surligneur: G(
    '<g transform="rotate(35 12 12)"><rect x="8" y="9.5" width="8" height="9" rx="1.8"/>' +
    '<path d="M9 9.5V5.8L11 3.5h2.4L15 5.8v3.7M8 13h8"/></g><path d="M3.5 21h8" stroke-width="2.6" opacity=".55"/>'),
  pinceau: G(
    '<g transform="rotate(45 12 12)"><path d="M12 2.8v8"/><path d="M10 11h4v3h-4z"/>' +
    '<path d="M10 14h4c.3 3 1 4-2 7-3-3-2.3-4-2-7z"/></g>' + etincelle(19.2, 19.2, 2.4)),
  plume: G(
    '<path d="M12 20.5c2.7-3 4-6 4-8.5 0-2-1-3.8-2-4.8h-4c-1 1-2 2.8-2 4.8 0 2.5 1.3 5.5 4 8.5z"/>' +
    '<path d="M12 20.5V13.2M10 7.2V3.8h4v3.4"/><circle cx="12" cy="11.8" r="1.3"/>'),
  aerographe: G(
    '<rect x="4.5" y="10" width="8.5" height="10.5" rx="1.8"/><path d="M6.2 10V7.5h5V10M8.7 7.5V5.2h2.5"/>' +
    point(16.2, 6.2) + point(19.6, 4.6) + point(18.6, 8.8) + point(21.2, 7.6, 0.8) + point(16.8, 11.8, 0.8)),
  fusain: G(
    '<g transform="rotate(40 12 10)"><rect x="9.2" y="2.5" width="5.6" height="13" rx="2.2"/></g>' +
    point(11, 7.2, 0.7) + point(13.2, 9.8, 0.7) + point(11.4, 12.2, 0.7) +
    point(5.5, 19.2, 0.9) + point(9, 20.6, 0.9) + point(13.2, 19.6, 0.9) + point(17.8, 18.8, 0.9)),
  aquarelle: G(
    '<path d="M9 3.5c2.5 3.2 4.2 5.5 4.2 7.6a4.2 4.2 0 0 1-8.4 0c0-2.1 1.7-4.4 4.2-7.6z"/>' +
    '<path d="M20.5 9.5L15 15"/><path d="M15 15c-2 0-3 1.5-3 3.5 2 0 3.5-1 3.5-3z"/>' +
    '<path d="M4 21q2-2 4 0t4 0"/>'),
  lissage: G(
    '<path d="M3 14l1.8-4 1.8 4 1.8-4 1.8 4"/><path d="M10.2 14C12.5 14 14 10 16.5 10S19.5 14 21 14"/>') + etincelle(18.5, 5.5, 2.4),
};

// Catégories de la bibliothèque de pinceaux -> icône.
export const CATEGORIES_ICONES = {
  ecriture: 'stylo',
  peinture: 'pinceau',
  texture: 'fusain',
  outils: 'pipette',
};

// Markup SVG (chaîne) d'une icône. Nom inconnu : svg vide.
export function ico(nom, classe = '') {
  return `<svg class="ico ${classe}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom] ?? ''}</svg>`;
}

// Même chose, sous forme d'élément SVG prêt à insérer dans le DOM.
export function icoEl(nom, classe = '') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', `ico ${classe}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONES[nom] ?? '';
  return svg;
}
