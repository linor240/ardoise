// Pinceaux « à tampons » : le trait est une suite d'empreintes (tampons) posées le long du chemin,
// comme dans les logiciels de peinture : forme de la pointe, grain, espacement, flux, variations.

const TAILLE_TAMPON = 128;
const tampons = new Map(); // clé forme|couleur → canvas

// Grain : bruit fixe (graine constante) pour que le même trait se redessine pareil.
let grainCanvas = null;
function grain() {
  if (grainCanvas) return grainCanvas;
  const c = document.createElement('canvas'); c.width = c.height = TAILLE_TAMPON;
  const x = c.getContext('2d'), img = x.createImageData(TAILLE_TAMPON, TAILLE_TAMPON);
  let s = 1234567;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rnd(); img.data[i + 3] = v > 0.45 ? Math.round((v - 0.45) / 0.55 * 255) : 0;
  }
  x.putImageData(img, 0, 0);
  return (grainCanvas = c);
}

function tampon(forme, couleur) {
  const k = forme + '|' + couleur;
  if (tampons.has(k)) return tampons.get(k);
  const c = document.createElement('canvas'); c.width = c.height = TAILLE_TAMPON;
  const x = c.getContext('2d'), m = TAILLE_TAMPON / 2;
  if (forme === 'doux' || forme === 'aquarelle') {
    const g = x.createRadialGradient(m, m, 0, m, m, m);
    g.addColorStop(0, couleur);
    g.addColorStop(forme === 'aquarelle' ? 0.7 : 0.35, couleur + (forme === 'aquarelle' ? 'cc' : '88'));
    g.addColorStop(1, couleur + '00');
    x.fillStyle = g; x.fillRect(0, 0, TAILLE_TAMPON, TAILLE_TAMPON);
  } else if (forme === 'fusain') {
    x.fillStyle = couleur; x.beginPath(); x.arc(m, m, m * 0.95, 0, 7); x.fill();
    x.globalCompositeOperation = 'destination-in'; x.drawImage(grain(), 0, 0);
  } else if (forme === 'plume') { // pointe plate, inclinée : traits pleins et déliés
    x.translate(m, m); x.rotate(-Math.PI / 4); x.fillStyle = couleur;
    x.beginPath(); x.ellipse(0, 0, m * 0.95, m * 0.22, 0, 0, 7); x.fill();
  } else { // dur
    x.fillStyle = couleur; x.beginPath(); x.arc(m, m, m * 0.98, 0, 7); x.fill();
  }
  tampons.set(k, c);
  return c;
}

// Petit hasard reproductible par trait (pour les variations de taille, d'angle et de position).
const hasard = n => { const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * Pose les tampons des points [de, a) du trait t. L'état (distance restante avant le prochain tampon)
 * est gardé dans t._t pour continuer exactement au même endroit pendant le tracé en direct.
 */
export function dessinerTampons(ctx, t, R, de, a, o, fin) {
  const p = t.pts, n = p.length / 3;
  if (!t._t || de === 0) // non énumérable : ne part pas dans la sauvegarde
    Object.defineProperty(t, '_t', { value: { reste: 0, k: 0 }, writable: true, configurable: true, enumerable: false });
  const st = t._t, tp = tampon(o.forme, t.c);
  const pas = Math.max(0.6, t.s * o.espacement);
  const poser = (x, y, pr) => {
    const k = st.k++;
    const taille = t.s * (o.pmin + (1 - o.pmin) * pr) * (1 + (hasard(k) - 0.5) * (o.varTaille || 0));
    const flux = o.flux * (o.fluxPression ? 0.25 + 0.75 * pr : 1);
    const jx = (hasard(k + 7) - 0.5) * (o.diffusion || 0) * t.s, jy = (hasard(k + 13) - 0.5) * (o.diffusion || 0) * t.s;
    const d = taille * R;
    ctx.globalAlpha = Math.min(1, flux);
    if (o.rotation) {
      ctx.save(); ctx.translate((x + jx) * R, (y + jy) * R); ctx.rotate(hasard(k + 3) * Math.PI * 2);
      ctx.drawImage(tp, -d / 2, -d / 2, d, d); ctx.restore();
    } else ctx.drawImage(tp, (x + jx) * R - d / 2, (y + jy) * R - d / 2, d, d);
  };
  if (n === 1) { if (fin && de === 0) poser(p[0], p[1], p[2]); ctx.globalAlpha = 1; return; }
  for (let i = Math.max(de, 1); i < a && i < n; i++) {
    const x0 = p[i * 3 - 3], y0 = p[i * 3 - 2], p0 = p[i * 3 - 1];
    const x1 = p[i * 3], y1 = p[i * 3 + 1], p1 = p[i * 3 + 2];
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (i === 1 && st.k === 0) poser(x0, y0, p0 * 0.5);
    let d = pas - st.reste;
    while (d <= L) {
      const f = d / L;
      poser(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, p0 + (p1 - p0) * f);
      d += pas;
    }
    st.reste = L - (d - pas);
  }
  ctx.globalAlpha = 1;
}
