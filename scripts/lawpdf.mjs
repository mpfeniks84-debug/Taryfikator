// Zamienia PDF z Dziennika Ustaw na wiersze tekstu (jedna jednostka redakcyjna = jeden wiersz).
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
const START = /^(Art\.\s*\d|§\s*\d|\d+[a-z]*\.\s|\d+[a-z]*\)\s|[a-z]{1,2}\)\s|–\s|CZĘŚĆ|Część|DZIAŁ|Dział|Rozdział|ROZDZIAŁ|Oddział|TYTUŁ|Tytuł|Załącznik)/;
export async function pdfLines(buf) {
  const doc = await getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise;
  const L = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    // pomijamy drobny druk: przypisy na dole strony i odnośniki w górnym indeksie
    const cnt = {};
    for (const t of c.items) if (t.str.trim()) { const h = Math.round(Math.abs(t.transform[3]) * 2) / 2; cnt[h] = (cnt[h] || 0) + t.str.length; }
    const body = +Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
    // początek przypisów: mały numer „N)” na początku wiersza – wszystko niżej pomijamy
    let footY = -1;
    c.items.forEach((t, k) => {
      if (footY < 0 && /^\d+\)$/.test(t.str.trim()) && Math.abs(t.transform[3]) < body * 0.75) {
        const nx = c.items.slice(k + 1).find(u => u.str.trim());
        if (nx && Math.abs(nx.transform[3]) < body * 0.95 && nx.transform[4] < 120) footY = t.transform[5] + 6;
      }
    });
    let s = '', pe = null, py = null;
    for (const t of c.items) {
      if ((footY > 0 && t.transform[5] <= footY && Math.abs(t.transform[3]) < body * 0.95) || (t.str.trim() && Math.abs(t.transform[3]) < body * 0.85)) { if (t.hasEOL && !s.endsWith('\n')) { s += '\n'; pe = null; } continue; }
      const x = t.transform[4], y = t.transform[5];
      if (pe !== null && y === py && x - pe > 0.8 && !/\s$/.test(s) && !/^\s/.test(t.str)) s += ' ';
      s += t.str; pe = x + t.width; py = y;
      if (t.hasEOL) { s += '\n'; pe = null; }
    }
    for (let l of s.split('\n')) {
      l = l.replace(/©\s*Kancelaria Sejmu\s*s\.\s*\d+\s*\/\s*\d+(\s*\d{4}-\d{2}-\d{2})?/g, ' ').replace(/[\s\uFEFF]+/g, ' ').trim();
      if (!l || /^Dziennik Ustaw\s*–\s*\d+\s*–\s*Poz\.\s*\d+$/.test(l) || /^Poz\.\s*\d+$/.test(l)) continue;
      L.push(l);
    }
  }
  const out = [];
  for (const l of L) {
    if (out.length && !START.test(l)) { const p = out[out.length - 1]; out[out.length - 1] = /[a-ząćęłńóśźż]-$/i.test(p) ? p.slice(0, -1) + l : p + ' ' + l; }
    else out.push(l);
  }
  return out;
}
