// Service worker : garde l'appli dans l'iPad pour qu'elle s'ouvre sans connexion.
// Changer VERSION à chaque mise en ligne : l'iPad télécharge alors la nouvelle version en arrière-plan.
const VERSION = 'ardoise-v3';
const FICHIERS = ['./', 'index.html', 'style.css', 'verre.css', 'app.js', 'commun.js', 'editeur.js', 'moteur.js',
  'tablette.js', 'icones.js', 'couleur.js', 'formes.js', 'editeur.css', 'stockage.js', 'synchro.js', 'pdf.js', 'pinceaux.js', 'manifest.json', 'icone.png', 'icone-ios.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// D'abord le cache (instantané, marche hors ligne), puis mise à jour silencieuse depuis le réseau.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // le relais passe directement
  e.respondWith(caches.open(VERSION).then(async c => {
    const cle = e.request.mode === 'navigate' ? 'index.html' : e.request;
    const enCache = await c.match(cle, { ignoreSearch: true });
    const reseau = fetch(e.request).then(r => { if (r.ok) c.put(cle, r.clone()); return r; }).catch(() => null);
    return enCache || (await reseau) || new Response('Hors ligne', { status: 503 });
  }));
});
