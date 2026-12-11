// Moteur de dessin : traits vectoriels sensibles à la pression, rendus sur des canvas.
// Un trait = { o: outil, c: couleur, s: taille, a: opacité, pts: [x, y, p, x, y, p, …] } en unités de page.
// Pinceaux « art » : réservés aux dessins. « forme » = pinceau à tampons (voir pinceaux.js).
import { dessinerTampons } from './pinceaux.js';

export const OUTILS = {
  stylo:      { nom: 'Stylo',      ico: '✒️', pmin: 0.35, taille: 3,  a: 1, effile: true },
  crayon:     { nom: 'Crayon',     ico: '✏️', pmin: 0.55, taille: 2.5, a: 1, grain: true },
  pinceau:    { nom: 'Pinceau',    ico: '🖌️', pmin: 0.08, taille: 22, a: 1, art: true, effile: true },
  plume:      { nom: 'Plume (calligraphie)', ico: '🪶', pmin: 0.3, taille: 14, a: 1, art: true,
                forme: 'plume', espacement: 0.04, flux: 1 },
  aerographe: { nom: 'Aérographe', ico: '💨', pmin: 0.5,  taille: 60, a: 1, art: true,
                forme: 'doux', espacement: 0.12, flux: 0.1, fluxPression: true },
  fusain:     { nom: 'Fusain',     ico: '🪵', pmin: 0.3,  taille: 18, a: 1, art: true,
                forme: 'fusain', espacement: 0.1, flux: 0.55, rotation: true, varTaille: 0.3, fluxPression: true },
  aquarelle:  { nom: 'Aquarelle',  ico: '💧', pmin: 0.4,  taille: 40, a: 1, art: true, multiply: true,
                forme: 'aquarelle', espacement: 0.08, flux: 0.07, diffusion: 0.15, varTaille: 0.4, fluxPression: true },
  feutre:     { nom: 'Feutre',     ico: '🖊️', pmin: 1,    taille: 6,  a: 1 },
  surligneur: { nom: 'Surligneur', ico: '🖍️', pmin: 1,    taille: 22, a: 0.35, multiply: true },
  remplir:    { nom: 'Remplissage', ico: '🪣', art: true, remplir: true, taille: 0, a: 1 },
  gomme:      { nom: 'Gomme',      ico: '🧽', pmin: 0.5,  taille: 24, a: 1, gomme: true },
  pipette:    { nom: 'Pipette',    ico: '🎯', dessin: true },
};

const largeur = (t, p) => {
  const o = OUTILS[t.o];
  return Math.max(0.3, t.s * (o.pmin + (1 - o.pmin) * p));
};
// Effilage : les traits s'affinent au début (et à la fin une fois terminés), comme un vrai pinceau.
const EFFILE = 7;
const effile = (i, n, fin) => Math.min(1, 0.25 + 0.75 * (i + 1) / EFFILE, fin ? 0.25 + 0.75 * (n - i) / EFFILE : 1);

/** Dessine les morceaux [de, a) du trait (un morceau par point, lissé en courbes). */
export function dessinerMorceaux(ctx, t, R, de, a, fin) {
  const p = t.pts, n = p.length / 3, o = OUTILS[t.o];
  if (o.forme) return dessinerTampons(ctx, t, R, de, a, o, fin);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = t.c;
  if (n === 1) { // simple point
    const w = largeur(t, p[2]) * R;
    ctx.globalAlpha = o.grain ? 0.25 + 0.65 * p[2] : 1;
    ctx.beginPath(); ctx.arc(p[0] * R, p[1] * R, w / 2, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const mx = i => (p[i * 3] + p[i * 3 + 3]) / 2, my = i => (p[i * 3 + 1] + p[i * 3 + 4]) / 2;
  for (let i = Math.max(de, 0); i < a && i < n; i++) {
    let x0, y0, x1, y1;
    if (i === 0) { x0 = p[0]; y0 = p[1]; } else { x0 = mx(i - 1); y0 = my(i - 1); }
    const last = i === n - 1;
    if (last && !fin) continue; // le dernier morceau bouge encore
    if (last) { x1 = p[i * 3]; y1 = p[i * 3 + 1]; }
    else { x1 = mx(i); y1 = my(i); }
    const pr = p[i * 3 + 2];
    ctx.lineWidth = largeur(t, pr) * R * (o.effile && !t.f && n > EFFILE * 2 ? effile(i, n, fin) : 1);
    ctx.globalAlpha = o.grain ? 0.2 + 0.7 * pr : 1;
    ctx.beginPath();
    ctx.moveTo(x0 * R, y0 * R);
    if (i === 0 || last) ctx.lineTo(x1 * R, y1 * R);
    else ctx.quadraticCurveTo(p[i * 3] * R, p[i * 3 + 1] * R, x1 * R, y1 * R);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function boite(t) {
  const p = t.pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
  }
  const m = t.s + 2;
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}

/** Rend un calque complet à partir de ses traits. `tmp` est un canvas de même taille. */
export function rendreCalque(ctx, tmp, calque, R) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  const tctx = tmp.getContext('2d');
  for (const t of calque.traits) composer(ctx, tctx, t, R, calque.verrou);
}

/** Pose un trait terminé sur un calque (en passant par `tmp` si opacité ou fusion).
 *  verrou : transparence verrouillée, on ne peint que là où le calque a déjà de la matière. */
export function composer(ctx, tctx, t, R, verrou = false) {
  const o = OUTILS[t.o];
  if (o.remplir) return remplir(ctx, t, R, verrou);
  if (o.gomme) {
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    dessinerMorceaux(ctx, { ...t, c: '#000' }, R, 0, 1e9, true);
    ctx.restore(); return;
  }
  if (t.a >= 1 && !o.multiply && !o.grain && !verrou) { dessinerMorceaux(ctx, t, R, 0, 1e9, true); return; }
  const [a, b, c, d] = boite(t).map(v => v * R);
  const x = Math.max(0, Math.floor(a)), y = Math.max(0, Math.floor(b));
  const w = Math.min(ctx.canvas.width, Math.ceil(c)) - x, h = Math.min(ctx.canvas.height, Math.ceil(d)) - y;
  if (w <= 0 || h <= 0) return;
  tctx.clearRect(x, y, w, h);
  dessinerMorceaux(tctx, t, R, 0, 1e9, true);
  ctx.save();
  ctx.globalAlpha = t.a;
  if (verrou) ctx.globalCompositeOperation = 'source-atop';
  else if (o.multiply) ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(tctx.canvas, x, y, w, h, x, y, w, h);
  ctx.restore();
  tctx.clearRect(x, y, w, h);
}

// ------------------------------------------------------------------ remplissage
// Trait de remplissage : { o: 'remplir', c, a, pts: [x, y, 0] }. Remplit la zone fermée du calque
// autour du point (lignes du calque comme bords), en passant 1 px sous les bords pour ne pas laisser de liseré.
const hex2rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export function remplir(ctx, t, R, verrou) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const x0 = Math.floor(t.pts[0] * R), y0 = Math.floor(t.pts[1] * R);
  if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const i0 = (y0 * W + x0) * 4, ref = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
  const tol = 40;
  const pareil = j => {
    const a = d[j + 3];
    if (ref[3] < 8) return a < 60; // zone vide : on s'arrête aux traits
    return Math.abs(d[j] - ref[0]) + Math.abs(d[j + 1] - ref[1]) + Math.abs(d[j + 2] - ref[2]) + Math.abs(a - ref[3]) < tol * 2;
  };
  const masque = new Uint8Array(W * H), pile = [x0, y0];
  while (pile.length) { // remplissage par lignes
    const y = pile.pop(); let x = pile.pop();
    while (x > 0 && !masque[y * W + x - 1] && pareil((y * W + x - 1) * 4)) x--;
    let haut = false, bas = false;
    for (; x < W; x++) {
      const k = y * W + x;
      if (masque[k] || !pareil(k * 4)) break;
      masque[k] = 1;
      if (y > 0) { const v = !masque[k - W] && pareil((k - W) * 4); if (v && !haut) pile.push(x, y - 1); haut = v; }
      if (y < H - 1) { const v = !masque[k + W] && pareil((k + W) * 4); if (v && !bas) pile.push(x, y + 1); bas = v; }
    }
  }
  const [r, g, b] = hex2rgb(t.c), A = Math.round((t.a ?? 1) * 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    const dedans = masque[k] || (x > 0 && masque[k - 1]) || (x < W - 1 && masque[k + 1]) || (y > 0 && masque[k - W]) || (y < H - 1 && masque[k + W]);
    if (!dedans) continue;
    const j = k * 4, sa = d[j + 3] / 255;
    if (verrou && sa === 0) continue;
    // ce qui est déjà là passe au-dessus de la couleur (les bords des traits restent nets)
    const ca = A / 255 * (1 - sa), oa = sa + ca;
    if (oa <= 0) continue;
    d[j] = (d[j] * sa + r * ca) / oa; d[j + 1] = (d[j + 1] * sa + g * ca) / oa; d[j + 2] = (d[j + 2] * sa + b * ca) / oa;
    d[j + 3] = (verrou ? sa : oa) * 255;
  }
  ctx.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ papier
export function dessinerPapier(ctx, doc, R) {
  const W = doc.w * R, H = doc.h * R, mm = doc.w / 210 * R;
  ctx.fillStyle = doc.fond || '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (doc.genre !== 'notes') return;
  const trait = (x0, y0, x1, y1, c, l) => { ctx.strokeStyle = c; ctx.lineWidth = l; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  const haut = 20 * mm;
  switch (doc.papier) {
    case 'seyes': {
      for (let y = haut, k = 0; y < H - 8 * mm; y += 2 * mm, k++)
        trait(0, y, W, y, k % 4 === 0 ? '#9db6dd' : '#d5e0f2', k % 4 === 0 ? 1.4 * R : 0.8 * R);
      for (let x = 32 * mm + 8 * mm; x < W; x += 8 * mm) trait(x, haut, x, H - 8 * mm, '#d5e0f2', 0.8 * R);
      trait(32 * mm, 0, 32 * mm, H, '#e88a9a', 1.4 * R);
      break;
    }
    case 'carreaux':
      for (let y = 10 * mm; y < H; y += 5 * mm) trait(0, y, W, y, '#cbd8ee', 0.8 * R);
      for (let x = 5 * mm; x < W; x += 5 * mm) trait(x, 0, x, H, '#cbd8ee', 0.8 * R);
      break;
    case 'lignes':
      for (let y = haut; y < H - 8 * mm; y += 8 * mm) trait(0, y, W, y, '#b9cbe8', 1 * R);
      trait(25 * mm, 0, 25 * mm, H, '#e88a9a', 1.2 * R);
      break;
    case 'points':
      ctx.fillStyle = '#b0b8c8';
      for (let y = 5 * mm; y < H; y += 5 * mm) for (let x = 5 * mm; x < W; x += 5 * mm) ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
      break;
  }
}
