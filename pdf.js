// Fabrique un PDF (une image JPEG par page), sans bibliothèque et sans réseau.
// pages : [{ octets: Uint8Array JPEG, w, h }] ; largeurMm : largeur de page voulue (210 = A4), sinon 96 ppp.
export function pdfDepuisJpeg(pages, largeurMm = null) {
  const enc = new TextEncoder();
  const morceaux = [], decalages = [];
  let taille = 0;
  const ajouter = x => { const b = typeof x === 'string' ? enc.encode(x) : x; morceaux.push(b); taille += b.length; };
  const objet = (n, contenu) => { decalages[n] = taille; ajouter(`${n} 0 obj\n`); contenu(); ajouter('\nendobj\n'); };

  ajouter('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length, kids = [];
  // objets : 1 catalogue, 2 arbre des pages, puis par page : page, image, contenu
  pages.forEach((_, i) => kids.push(`${3 + i * 3} 0 R`));
  objet(1, () => ajouter('<< /Type /Catalog /Pages 2 0 R >>'));
  objet(2, () => ajouter(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`));
  pages.forEach((p, i) => {
    const pg = 3 + i * 3, im = pg + 1, ct = pg + 2;
    const W = largeurMm ? largeurMm * 72 / 25.4 : p.w * 0.75, H = W * p.h / p.w;
    const dessin = `q ${W.toFixed(2)} 0 0 ${H.toFixed(2)} 0 0 cm /Im0 Do Q`;
    objet(pg, () => ajouter(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    objet(im, () => {
      ajouter(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.octets.length} >>\nstream\n`);
      ajouter(p.octets); ajouter('\nendstream');
    });
    objet(ct, () => ajouter(`<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`));
  });
  const total = 3 + n * 3, xref = taille;
  ajouter(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) ajouter(String(decalages[i]).padStart(10, '0') + ' 00000 n \n');
  ajouter(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(morceaux, { type: 'application/pdf' });
}
