// formes.js — reconnaissance de formes pour l'ardoise.
// Module ES pur, sans DOM. Quand l'utilisateur trace une forme approximative
// puis garde le stylet immobile, `reconnaitre` renvoie la forme parfaite.
//
// Format des points : tableau plat [x, y, p, x, y, p, …] en unités de page,
// p = pression 0..1.
//
// API :
//   reconnaitre(pts)                 -> null | forme
//   remettreAEchelle(forme, x, y)    -> nouveau tableau pts (stylet qui bouge)
//
// Formes renvoyées (toutes ont aussi `pts`, plus `fin` = dernier point du
// tracé d'origine et `p` = pression moyenne, utilisés par remettreAEchelle) :
//   { type:'ligne', pts }                                   (2 points)
//   { type:'cercle', cx, cy, r, pts }
//   { type:'ellipse', cx, cy, rx, ry, angle, pts }          (angle en radians, axe de rx)
//   { type:'rectangle'|'triangle', sommets:[[x,y],…], pts }
//   { type:'polyligne', sommets, pts }                      (2 à 4 segments)

const PAS = 3;            // espacement visé des points générés
const MIN_PTS = 48;       // minimum de points pour une courbe fermée
const N_OUVERT = 128;     // rééchantillonnage du tracé brut
const N_FERME = 96;       // rééchantillonnage de la courbe fermée

// ───────────────────────── utilitaires géométriques ─────────────────────────

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Paramètre (0..1) du dernier calcul de distSegment.
let _t = 0;

// Distance d'un point à un segment ; le paramètre projeté est laissé dans _t.
function distSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = 0;
  if (l2 > 1e-12) {
    t = ((px - ax) * dx + (py - ay) * dy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
  }
  _t = t;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Rééchantillonne une polyligne à N points équidistants (en abscisse curviligne).
// ferme = true : le dernier point est relié au premier, N points sans doublon.
function reechantillonner(X, Y, N, ferme) {
  const n = X.length;
  const m = ferme ? n + 1 : n;
  const cum = new Float64Array(m);
  for (let i = 1; i < m; i++) {
    const a = i - 1, b = i % n;
    cum[i] = cum[i - 1] + Math.hypot(X[b] - X[a], Y[b] - Y[a]);
  }
  const L = cum[m - 1];
  const ox = new Float64Array(N), oy = new Float64Array(N);
  if (L < 1e-9) {
    ox.fill(X[0]); oy.fill(Y[0]);
    return { X: ox, Y: oy, L: 0 };
  }
  let s = 0;
  for (let k = 0; k < N; k++) {
    const t = ferme ? (k * L) / N : (k * L) / (N - 1);
    while (s < m - 2 && cum[s + 1] < t) s++;
    const a = s, b = (s + 1) % n;
    const seg = cum[s + 1] - cum[s];
    let u = seg > 1e-12 ? (t - cum[s]) / seg : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    ox[k] = X[a] + (X[b] - X[a]) * u;
    oy[k] = Y[a] + (Y[b] - Y[a]) * u;
  }
  return { X: ox, Y: oy, L };
}

// Un passage de lissage binomial (1-2-1). Les extrémités d'un tracé ouvert restent fixes.
function lisser(X, Y, ferme) {
  const n = X.length;
  const nx = Float64Array.from(X), ny = Float64Array.from(Y);
  const a = ferme ? 0 : 1, b = ferme ? n : n - 1;
  for (let i = a; i < b; i++) {
    const p = (i - 1 + n) % n, q = (i + 1) % n;
    nx[i] = 0.25 * X[p] + 0.5 * X[i] + 0.25 * X[q];
    ny[i] = 0.25 * Y[p] + 0.5 * Y[i] + 0.25 * Y[q];
  }
  return { X: nx, Y: ny };
}

// Ramer–Douglas–Peucker : renvoie les indices conservés (croissants).
function rdp(X, Y, tol) {
  const n = X.length;
  const garde = new Uint8Array(n);
  garde[0] = 1; garde[n - 1] = 1;
  const pile = [0, n - 1];
  while (pile.length) {
    const b = pile.pop(), a = pile.pop();
    let dm = -1, im = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distSegment(X[i], Y[i], X[a], Y[a], X[b], Y[b]);
      if (d > dm) { dm = d; im = i; }
    }
    if (im >= 0 && dm > tol) {
      garde[im] = 1;
      pile.push(a, im, im, b);
    }
  }
  const idx = [];
  for (let i = 0; i < n; i++) if (garde[i]) idx.push(i);
  return idx;
}

// Résolution d'un petit système linéaire (pivot partiel). null si singulier.
function resoudre(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// ───────────────────────── polygones / polylignes ─────────────────────────

function angleVirage(a, b, c) {
  // Angle de déviation (degrés) en b entre a→b et b→c : 0 = aligné.
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * 180 / Math.PI;
}

function angleInterieur(V, k) {
  const n = V.length;
  const p = V[(k - 1 + n) % n], c = V[k], q = V[(k + 1) % n];
  const ux = p[0] - c[0], uy = p[1] - c[1], vx = q[0] - c[0], vy = q[1] - c[1];
  const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (l < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / l))) * 180 / Math.PI;
}

// Fusionne les sommets trop proches et supprime les sommets quasi alignés.
function nettoyer(V, cyc, D) {
  const seuilProche = 0.10 * D, seuilAngle = 25;
  V = V.map((v) => [v[0], v[1]]);
  let change = true;
  while (change && V.length > 2) {
    change = false;
    const n = V.length;
    // 1) paire de sommets voisins la plus proche
    let best = -1, bd = seuilProche;
    const nb = cyc ? n : n - 1;
    for (let i = 0; i < nb; i++) {
      const j = (i + 1) % n;
      const d = dist(V[i][0], V[i][1], V[j][0], V[j][1]);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) {
      const i = best, j = (i + 1) % n;
      let m;
      if (!cyc && i === 0) m = V[0];
      else if (!cyc && j === n - 1) m = V[n - 1];
      else m = [(V[i][0] + V[j][0]) / 2, (V[i][1] + V[j][1]) / 2];
      const W = [];
      for (let k = 0; k < n; k++) {
        if (k === j) continue;
        W.push(k === i ? m : V[k]);
      }
      V = W;
      change = true;
      continue;
    }
    // 2) sommet le plus aligné
    let bk = -1, ba = seuilAngle;
    const k0 = cyc ? 0 : 1, k1 = cyc ? n : n - 1;
    for (let k = k0; k < k1; k++) {
      const a = angleVirage(V[(k - 1 + n) % n], V[k], V[(k + 1) % n]);
      if (a < ba) { ba = a; bk = k; }
    }
    if (bk >= 0) {
      V.splice(bk, 1);
      change = true;
    }
  }
  return V;
}

// Ajuste une droite (moindres carrés totaux) sur une liste d'indices de points.
function droiteTLS(PX, PY, ids) {
  let mx = 0, my = 0;
  for (const i of ids) { mx += PX[i]; my += PY[i]; }
  mx /= ids.length; my /= ids.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const i of ids) {
    const dx = PX[i] - mx, dy = PY[i] - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { mx, my, dx: Math.cos(a), dy: Math.sin(a) };
}

// Affine les sommets : chaque côté est ajusté sur les points qui lui sont proches,
// les sommets sont les intersections des droites consécutives.
function affiner(V, ferme, PX, PY, D) {
  const n = V.length;
  const nb = ferme ? n : n - 1;
  const listes = Array.from({ length: nb }, () => []);
  for (let i = 0; i < PX.length; i++) {
    let be = -1, bd = Infinity, bt = 0;
    for (let e = 0; e < nb; e++) {
      const a = V[e], b = V[(e + 1) % n];
      const d = distSegment(PX[i], PY[i], a[0], a[1], b[0], b[1]);
      if (d < bd) { bd = d; be = e; bt = _t; }
    }
    if (be < 0 || bd > 0.15 * D) continue;
    const tlo = !ferme && be === 0 ? -1 : 0.12;
    const thi = !ferme && be === nb - 1 ? 2 : 0.88;
    if (bt >= tlo && bt <= thi) listes[be].push(i);
  }
  const lignes = [];
  for (let e = 0; e < nb; e++) {
    const a = V[e], b = V[(e + 1) % n];
    if (listes[e].length >= 3) {
      lignes.push(droiteTLS(PX, PY, listes[e]));
    } else {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      lignes.push({ mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l });
    }
  }
  const inter = (l1, l2, defaut) => {
    const cr = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(cr) < 0.17) return defaut;
    const t = ((l2.mx - l1.mx) * l2.dy - (l2.my - l1.my) * l2.dx) / cr;
    const p = [l1.mx + t * l1.dx, l1.my + t * l1.dy];
    return dist(p[0], p[1], defaut[0], defaut[1]) > 0.3 * D ? defaut : p;
  };
  const proj = (l, v) => {
    const t = (v[0] - l.mx) * l.dx + (v[1] - l.my) * l.dy;
    return [l.mx + t * l.dx, l.my + t * l.dy];
  };
  const W = [];
  if (ferme) {
    for (let k = 0; k < n; k++) W.push(inter(lignes[(k - 1 + n) % n], lignes[k], V[k]));
  } else {
    W.push(proj(lignes[0], V[0]));
    for (let k = 1; k < n - 1; k++) W.push(inter(lignes[k - 1], lignes[k], V[k]));
    W.push(proj(lignes[nb - 1], V[n - 1]));
  }
  return W;
}

// Écart quadratique moyen des points à la polyligne (fermée ou non).
function erreurPoly(V, ferme, PX, PY) {
  const n = V.length, nb = ferme ? n : n - 1;
  let s = 0;
  for (let i = 0; i < PX.length; i++) {
    let bd = Infinity;
    for (let e = 0; e < nb; e++) {
      const a = V[e], b = V[(e + 1) % n];
      const d = distSegment(PX[i], PY[i], a[0], a[1], b[0], b[1]);
      if (d < bd) bd = d;
    }
    s += bd * bd;
  }
  return Math.sqrt(s / PX.length);
}

// Vérifie qu'un polygone fermé de 3 ou 4 sommets est un triangle / rectangle plausible.
function typePolygone(V, D) {
  const n = V.length;
  if (n !== 3 && n !== 4) return null;
  let minCote = Infinity;
  for (let k = 0; k < n; k++) {
    const q = V[(k + 1) % n];
    minCote = Math.min(minCote, dist(V[k][0], V[k][1], q[0], q[1]));
  }
  if (n === 3) {
    if (minCote < 0.12 * D) return null;
    for (let k = 0; k < 3; k++) if (angleInterieur(V, k) < 15) return null;
    return 'triangle';
  }
  if (minCote < 0.08 * D) return null;
  let signe = 0;
  for (let k = 0; k < 4; k++) {
    const a = V[k], b = V[(k + 1) % 4], c = V[(k + 2) % 4];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const s = cr > 0 ? 1 : -1;
    if (signe === 0) signe = s; else if (s !== signe) return null;
    const ang = angleInterieur(V, k);
    if (Math.abs(ang - 90) > 20) return null;
  }
  return 'rectangle';
}

// Ramène 4 sommets à un vrai rectangle (rotation conservée, calée à 0/90° si < 8°).
function ajusterRectangle(V) {
  let sx = 0, sy = 0, cx = 0, cy = 0;
  for (let k = 0; k < 4; k++) {
    const a = V[k], b = V[(k + 1) % 4];
    const l = dist(a[0], a[1], b[0], b[1]);
    const ph = Math.atan2(b[1] - a[1], b[0] - a[0]);
    sx += l * Math.cos(4 * ph); sy += l * Math.sin(4 * ph);
    cx += a[0] / 4; cy += a[1] / 4;
  }
  let th = Math.atan2(sy, sx) / 4;
  const q = Math.PI / 2;
  th = th - Math.round(th / q) * q;                  // dans [-45°, 45°]
  if (Math.abs(th) < 8 * Math.PI / 180) th = 0;
  const ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux;
  const us = V.map((p) => (p[0] - cx) * ux + (p[1] - cy) * uy).sort((a, b) => a - b);
  const vs = V.map((p) => (p[0] - cx) * vx + (p[1] - cy) * vy).sort((a, b) => a - b);
  const u0 = (us[0] + us[1]) / 2, u1 = (us[2] + us[3]) / 2;
  const v0 = (vs[0] + vs[1]) / 2, v1 = (vs[2] + vs[3]) / 2;
  const coin = (u, v) => [cx + u * ux + v * vx, cy + u * uy + v * vy];
  return [coin(u0, v0), coin(u1, v0), coin(u1, v1), coin(u0, v1)];
}

// ───────────────────────── cercle / ellipse ─────────────────────────

// Kåsa : x²+y² + a·x + b·y + c = 0 en moindres carrés.
function ajusterCercle(X, Y) {
  const n = X.length;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += X[i]; my += Y[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sz = 0, sxz = 0, syz = 0;
  for (let i = 0; i < n; i++) {
    const x = X[i] - mx, y = Y[i] - my, z = x * x + y * y;
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y;
    sz += z; sxz += x * z; syz += y * z;
  }
  const sol = resoudre([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], [-sxz, -syz, -sz]);
  if (!sol) return null;
  const cx = -sol[0] / 2, cy = -sol[1] / 2;
  const r2 = cx * cx + cy * cy - sol[2];
  if (!(r2 > 0)) return null;
  const ccx = cx + mx, ccy = cy + my;
  // rayon moyen, puis erreur radiale relative
  let rm = 0;
  for (let i = 0; i < n; i++) rm += dist(X[i], Y[i], ccx, ccy);
  rm /= n;
  let e = 0;
  for (let i = 0; i < n; i++) {
    const d = dist(X[i], Y[i], ccx, ccy) - rm;
    e += d * d;
  }
  return { cx: ccx, cy: ccy, r: rm, err: Math.sqrt(e / n) / rm };
}

// Erreurs d'une ellipse sur les points : normalisée (|ρ-1|) et distance de Sampson.
function evaluerEllipse(X, Y, el) {
  const c = Math.cos(el.angle), s = Math.sin(el.angle);
  let en = 0, es = 0;
  const n = X.length;
  for (let i = 0; i < n; i++) {
    const dx = X[i] - el.cx, dy = Y[i] - el.cy;
    const u = dx * c + dy * s, v = -dx * s + dy * c;
    const rho = Math.sqrt((u / el.rx) ** 2 + (v / el.ry) ** 2);
    en += (rho - 1) ** 2;
    const f = rho * rho - 1;
    const g = 2 * Math.sqrt(u * u / el.rx ** 4 + v * v / el.ry ** 4);
    const d = g > 1e-12 ? f / g : 0;
    es += d * d;
  }
  return { errNorm: Math.sqrt(en / n), dist: Math.sqrt(es / n) };
}

function normaliserEllipse(el) {
  if (el.ry > el.rx) {
    [el.rx, el.ry] = [el.ry, el.rx];
    el.angle += Math.PI / 2;
  }
  el.angle = ((el.angle % Math.PI) + Math.PI) % Math.PI;
  return el;
}

// Ellipse : candidat PCA (moments d'ordre 2) et candidat conique algébrique
// (moindres carrés sur A·u²+B·uv+C·v²+D·u+E·v = 1) ; on garde le meilleur.
function ajusterEllipse(X, Y) {
  const n = X.length;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += X[i]; my += Y[i]; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = X[i] - mx, dy = Y[i] - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  sxx /= n; syy /= n; sxy /= n;
  const moy = (sxx + syy) / 2, dif = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy);
  const l1 = moy + dif, l2 = Math.max(moy - dif, 1e-9);
  const ratioPCA = Math.sqrt(l2 / l1);
  const cands = [];
  // candidat 1 : moments (pour un contour uniforme, variance = a²/2)
  cands.push(normaliserEllipse({
    cx: mx, cy: my, rx: Math.sqrt(2 * l1), ry: Math.sqrt(2 * l2),
    angle: 0.5 * Math.atan2(2 * sxy, sxx - syy),
  }));
  // candidat 2 : conique
  const s0 = Math.sqrt(sxx + syy) || 1;
  const A = Array.from({ length: 5 }, () => new Array(5).fill(0));
  const b = new Array(5).fill(0);
  for (let i = 0; i < n; i++) {
    const u = (X[i] - mx) / s0, v = (Y[i] - my) / s0;
    const f = [u * u, u * v, v * v, u, v];
    for (let r = 0; r < 5; r++) {
      b[r] += f[r];
      for (let c = 0; c < 5; c++) A[r][c] += f[r] * f[c];
    }
  }
  const sol = resoudre(A, b);
  if (sol) {
    const [a, bb, c, d, e] = sol;
    const det = a * c - bb * bb / 4;
    if (det > 1e-12 && a + c > 0) {
      const ccx = -0.5 * (c * d - (bb / 2) * e) / det;
      const ccy = -0.5 * (-(bb / 2) * d + a * e) / det;
      const s = 1 + a * ccx * ccx + bb * ccx * ccy + c * ccy * ccy;
      const mo = (a + c) / 2, df = Math.sqrt(((a - c) / 2) ** 2 + (bb / 2) ** 2);
      const m1 = mo + df, m2 = mo - df;
      if (s > 0 && m2 > 1e-12) {
        cands.push(normaliserEllipse({
          cx: mx + s0 * ccx, cy: my + s0 * ccy,
          rx: s0 * Math.sqrt(s / m2), ry: s0 * Math.sqrt(s / m1),
          angle: 0.5 * Math.atan2(bb, a - c) + Math.PI / 2,
        }));
      }
    }
  }
  let best = null;
  for (const el of cands) {
    if (!(el.rx > 0 && el.ry > 0)) continue;
    const ev = evaluerEllipse(X, Y, el);
    if (!best || ev.errNorm < best.errNorm) best = { ...el, ...ev };
  }
  if (best) best.ratioPCA = ratioPCA;
  return best ? best : { ratioPCA, errNorm: Infinity, dist: Infinity, rx: 0, ry: 0 };
}

// ───────────────────────── génération de points ─────────────────────────

function aplatir(liste, p) {
  const out = new Array(liste.length * 3);
  for (let i = 0; i < liste.length; i++) {
    out[3 * i] = liste[i][0]; out[3 * i + 1] = liste[i][1]; out[3 * i + 2] = p;
  }
  return out;
}

function ptsCercle(cx, cy, r, p) {
  const n = Math.max(MIN_PTS, Math.ceil((2 * Math.PI * r) / PAS));
  const L = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    L.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  L.push([L[0][0], L[0][1]]);
  return aplatir(L, p);
}

function ptsEllipse(cx, cy, rx, ry, angle, p) {
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(MIN_PTS, Math.ceil(per / PAS));
  const m = n * 3;
  const FX = new Float64Array(m), FY = new Float64Array(m);
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let k = 0; k < m; k++) {
    const t = (2 * Math.PI * k) / m;
    const u = rx * Math.cos(t), v = ry * Math.sin(t);
    FX[k] = cx + u * c - v * s;
    FY[k] = cy + u * s + v * c;
  }
  const R = reechantillonner(FX, FY, n, true);
  const L = [];
  for (let k = 0; k < n; k++) L.push([R.X[k], R.Y[k]]);
  L.push([L[0][0], L[0][1]]);
  return aplatir(L, p);
}

// Échantillonne une polyligne en conservant exactement les sommets.
function ptsPoly(V, ferme, p) {
  const n = V.length, nb = ferme ? n : n - 1;
  let P = 0;
  for (let e = 0; e < nb; e++) {
    const a = V[e], b = V[(e + 1) % n];
    P += dist(a[0], a[1], b[0], b[1]);
  }
  const L = [];
  for (let e = 0; e < nb; e++) {
    const a = V[e], b = V[(e + 1) % n];
    const len = dist(a[0], a[1], b[0], b[1]);
    const pas = Math.max(1, Math.ceil(len / PAS), P > 0 ? Math.ceil((MIN_PTS * len) / P) : 1);
    for (let k = 0; k < pas; k++) {
      const u = k / pas;
      L.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
  }
  const fin = ferme ? V[0] : V[n - 1];
  L.push([fin[0], fin[1]]);
  return aplatir(L, p);
}

// ───────────────────────── reconnaissance ─────────────────────────

export function reconnaitre(pts) {
  if (!pts || pts.length < 6) return null;
  const n = Math.floor(pts.length / 3);
  const xs = [], ys = [];
  let ps = 0, pn = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pts[3 * i], y = pts[3 * i + 1], p = pts[3 * i + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    xs.push(x); ys.push(y);
    if (Number.isFinite(p)) { ps += p; pn++; }
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (xs.length < 2) return null;
  const D = Math.hypot(maxX - minX, maxY - minY);
  if (D < 12) return null;                       // trop petit
  const pression = pn ? ps / pn : 0.5;
  const fin = [xs[xs.length - 1], ys[ys.length - 1]];

  let R = reechantillonner(xs, ys, N_OUVERT, false);
  if (R.L < 1e-6) return null;
  R = { ...lisser(R.X, R.Y, false), L: R.L };
  const X = R.X, Y = R.Y, N = X.length;

  // Fermé ? la fin (ou le point de retour du léger recouvrement) est près du début.
  let j = N - 1, dmin = dist(X[N - 1], Y[N - 1], X[0], Y[0]);
  for (let i = N - 1 - Math.round(0.22 * (N - 1)); i < N - 1; i++) {
    const d = dist(X[i], Y[i], X[0], Y[0]);
    if (d < dmin) { dmin = d; j = i; }
  }
  const forme = dmin < 0.25 * D
    ? analyserFerme(X, Y, j, D, pression)
    : analyserOuvert(xs, ys, X, Y, D, pression);
  if (forme) { forme.fin = fin; forme.p = pression; }
  return forme;
}

function analyserFerme(X, Y, j, D, p) {
  // Tracé utile : du début au point de retour (recouvrement coupé).
  const QX = Array.from(X.subarray(0, j + 1)), QY = Array.from(Y.subarray(0, j + 1));
  if (QX.length < 8) return null;
  // Courbe fermée uniforme (le trou éventuel est comblé par une corde).
  let C = reechantillonner(QX, QY, N_FERME, true);
  C = lisser(C.X, C.Y, true);
  const CX = C.X, CY = C.Y;

  // Chemin pour RDP : tracé + retour au point de départ.
  const RX = QX.slice(), RY = QY.slice();
  RX.push(QX[0]); RY.push(QY[0]);

  // Candidat polygone (tolérances 4 à 7 % de la diagonale).
  let poly = null;
  for (const tol of [0.04, 0.055, 0.07]) {
    const idx = rdp(RX, RY, tol * D);
    let V = idx.slice(0, -1).map((i) => [RX[i], RY[i]]);
    V = nettoyer(V, true, D);
    if (V.length !== 3 && V.length !== 4) continue;
    V = affiner(V, true, CX, CY, D);
    V = affiner(V, true, CX, CY, D);
    const type = typePolygone(V, D);
    if (!type) continue;
    const eP = erreurPoly(V, true, CX, CY) / D;
    if (eP > 0.05) continue;
    poly = { type, V, eP };
    break;
  }

  // Candidats cercle / ellipse.
  const cer = ajusterCercle(CX, CY);
  const ell = ajusterEllipse(CX, CY);
  const ratio = ell.ratioPCA;
  const estCercle = !!cer && cer.err < 0.09 && ratio > 0.82;
  const estEllipse = !estCercle && ell.errNorm < 0.10 && ell.ry / ell.rx > 0.2;
  const eE = Math.min(ell.dist, cer ? (cer.err * cer.r) : Infinity) / D;

  if (poly && (!(estCercle || estEllipse) || poly.eP <= 1.6 * eE + 0.008)) {
    if (poly.type === 'triangle') {
      return { type: 'triangle', sommets: poly.V, pts: ptsPoly(poly.V, true, p) };
    }
    const S = ajusterRectangle(poly.V);
    return { type: 'rectangle', sommets: S, pts: ptsPoly(S, true, p) };
  }
  if (estCercle) {
    return { type: 'cercle', cx: cer.cx, cy: cer.cy, r: cer.r, pts: ptsCercle(cer.cx, cer.cy, cer.r, p) };
  }
  if (estEllipse) {
    let { cx, cy, rx, ry, angle } = ell;
    // calage de l'angle sur 0 / 90° à moins de 4°
    const t = 4 * Math.PI / 180;
    if (angle < t || angle > Math.PI - t) angle = 0;
    else if (Math.abs(angle - Math.PI / 2) < t) { [rx, ry] = [ry, rx]; angle = 0; }
    return { type: 'ellipse', cx, cy, rx, ry, angle, pts: ptsEllipse(cx, cy, rx, ry, angle, p) };
  }
  return null;
}

function analyserOuvert(xs, ys, X, Y, D, p) {
  const N = X.length;
  const x0 = xs[0], y0 = ys[0], x1 = xs[xs.length - 1], y1 = ys[ys.length - 1];
  const Lc = dist(x0, y0, x1, y1);
  // Ligne droite : écart max à la corde < 4 % de la longueur.
  if (Lc > 1e-6) {
    let dev = 0;
    for (let i = 0; i < N; i++) {
      const d = Math.abs((X[i] - x0) * (y1 - y0) - (Y[i] - y0) * (x1 - x0)) / Lc;
      if (d > dev) dev = d;
    }
    if (dev < 0.04 * Lc) {
      let ax = x0, ay = y0, bx = x1, by = y1;
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const pas = Math.PI / 4;
      const cible = Math.round(ang / pas) * pas;
      if (Math.abs(ang - cible) < 4 * Math.PI / 180) {
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, h = Lc / 2;
        ax = mx - h * Math.cos(cible); ay = my - h * Math.sin(cible);
        bx = mx + h * Math.cos(cible); by = my + h * Math.sin(cible);
      }
      return { type: 'ligne', pts: aplatir([[ax, ay], [bx, by]], p) };
    }
  }
  // Polyligne de 2 à 4 segments.
  for (const tol of [0.035, 0.05]) {
    const idx = rdp(X, Y, tol * D);
    let V = idx.map((i) => [X[i], Y[i]]);
    V = nettoyer(V, false, D);
    const segs = V.length - 1;
    if (segs < 2 || segs > 4) continue;
    V = affiner(V, false, X, Y, D);
    V = affiner(V, false, X, Y, D);
    if (erreurPoly(V, false, X, Y) > 0.04 * D) continue;
    return { type: 'polyligne', sommets: V, pts: ptsPoly(V, false, p) };
  }
  return null;
}

// ───────────────────────── mise à l'échelle au stylet ─────────────────────────

function pressionForme(f) {
  if (Number.isFinite(f.p)) return f.p;
  return f.pts && f.pts.length >= 3 && Number.isFinite(f.pts[2]) ? f.pts[2] : 0.5;
}

// Après reconnaissance, le stylet reste posé et bouge en (x, y) : renvoie les
// nouveaux points de la forme redimensionnée. `forme` n'est jamais modifiée.
export function remettreAEchelle(forme, x, y) {
  const p = pressionForme(forme);
  switch (forme.type) {
    case 'cercle': {
      const r = Math.max(dist(x, y, forme.cx, forme.cy), 1);
      return ptsCercle(forme.cx, forme.cy, r, p);
    }
    case 'ellipse': {
      const c = Math.cos(forme.angle), s = Math.sin(forme.angle);
      const dx = x - forme.cx, dy = y - forme.cy;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      let k = Math.sqrt((u / forme.rx) ** 2 + (v / forme.ry) ** 2);
      k = Math.max(k, 2 / Math.min(forme.rx, forme.ry));   // axes d'au moins 2 unités
      return ptsEllipse(forme.cx, forme.cy, forme.rx * k, forme.ry * k, forme.angle, p);
    }
    case 'ligne':
      return aplatir([[forme.pts[0], forme.pts[1]], [x, y]], p);
    default: {
      const S = forme.sommets;
      let cx = 0, cy = 0;
      for (const v of S) { cx += v[0]; cy += v[1]; }
      cx /= S.length; cy /= S.length;
      const f = forme.fin || [forme.pts[forme.pts.length - 3], forme.pts[forme.pts.length - 2]];
      const d0 = dist(f[0], f[1], cx, cy);
      let k = d0 > 1e-6 ? dist(x, y, cx, cy) / d0 : 1;
      k = Math.max(k, 0.05);
      const S2 = S.map((v) => [cx + (v[0] - cx) * k, cy + (v[1] - cy) * k]);
      return ptsPoly(S2, forme.type !== 'polyligne', p);
    }
  }
}
