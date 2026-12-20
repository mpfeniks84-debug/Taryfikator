// Wycina wzory formularzy (załączniki) z urzędowych PDF-ów Dziennika Ustaw
// i zapisuje je jako osobne druki w www/druki/ + www/druki.json
import { mkdirSync, writeFileSync, copyFileSync, existsSync, cpSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const API = 'https://api.sejm.gov.pl/eli/acts/DU/';
const FORMS = [
  // Policja – zatrzymanie (ustawa o Policji)
  { id: 'pol-protokol-zatrzymania', act: '2023/2535', zal: 1 },
  { id: 'pol-pouczenie-zatrz-2a', act: '2023/2535', zal: 2 },
  { id: 'pol-pouczenie-zatrz-3', act: '2023/2535', zal: 3 },
  // k.p.k.
  { id: 'kpk-pouczenie-zatrzymany', act: '2015/835', zal: 0 },
  { id: 'kpk-pouczenie-podejrzany', act: '2024/1658', zal: 1 },
  { id: 'kpk-pouczenie-podejrzany-18', act: '2024/1658', zal: 2 },
  { id: 'kpk-pouczenie-pokrzywdzony', act: '2024/1658', zal: 3 },
  { id: 'kpk-pouczenie-pokrzywdzony-18', act: '2024/1658', zal: 4 },
  { id: 'kpk-pouczenie-swiadek', act: '2024/1658', zal: 5 },
  { id: 'kpk-pouczenie-swiadek-18', act: '2024/1658', zal: 6 },
  // Niebieska Karta
  { id: 'nk-a', act: '2023/1870', zal: 1 },
  { id: 'nk-b', act: '2023/1870', zal: 2 },
  { id: 'nk-c', act: '2023/1870', zal: 3 },
  { id: 'nk-d', act: '2023/1870', zal: 4 },
  // Przemoc domowa – nakazy i zakazy Policji
  { id: 'pd-nakaz-zakaz', act: '2023/1613', zal: 1 },
  { id: 'pd-kwestionariusz-ryzyka', act: '2023/1613', zal: 2 },
  // Straż Graniczna
  { id: 'sg-protokol-zatrzymania', act: '2023/2693', zal: 1 },
  { id: 'sg-protokol-zatrzymania-nieletni', act: '2023/2693', zal: 2 },
  { id: 'sg-pouczenie-zatrzymanego', act: '2023/2693', zal: 3 },
  { id: 'sg-nakaz-doprowadzenia', act: '2023/2693', zal: 6 },
  // Drogówka – rozporządzenie w sprawie kontroli ruchu drogowego (zał. 2 i 9 w brzmieniu z Dz.U. 2022 poz. 1778)
  { id: 'krd-pokwitowanie-pj', act: '2022/1778', zal: 2 },
  { id: 'krd-protokol-kontroli-technicznej', act: '2022/1778', zal: 1 },
  { id: 'krd-wniosek-badanie-techniczne', act: '2019/2141', zal: 3 },
  { id: 'krd-protokol-plomby', act: '2019/2141', zal: 10 },
  { id: 'krd-wniosek-badanie-lekarskie', act: '2019/2141', zal: 11 },
  { id: 'krd-wniosek-egzamin', act: '2019/2141', zal: 12 },
];

async function fetchBuf(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'taryfikator-build' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = new Uint8Array(await r.arrayBuffer());
  if (Buffer.from(b.subarray(0, 4)).toString() !== '%PDF') throw new Error('to nie jest PDF');
  return b;
}
async function pageTexts(buf) {
  const doc = await getDocument({ data: buf.slice(), verbosity: 0, cMapUrl: 'node_modules/pdfjs-dist/cmaps/', cMapPacked: true, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const c = await p.getTextContent();
    out.push(c.items.map(t => t.str).join(' ').replace(/\s+/g, ' '));
  }
  return out;
}
// Strona, na której zaczyna się załącznik nr N (nagłówek „Załącznik nr N do rozporządzenia”)
function annexStarts(texts) {
  const st = {};
  texts.forEach((t, i) => {
    // nagłówek strony: „Dziennik Ustaw – N – Poz. X” + początek treści
    const head = t.replace(/^\W*Dziennik Ustaw\s*–\s*\d+\s*–\s*/, '').slice(0, 260);
    let n = null;
    const m = head.match(/Załącznik\s+nr\s+(\d(?:\s?\d)*)\b(?!\s+do\s+(?:ustawy|obwieszczenia))/);
    if (m) n = m[1].replace(/\s/g, '');
    else if (/Załączniki\s+do\s+rozporządzenia/.test(head)) n = '1';
    else if (/Załącznik\s+do\s+rozporządzenia/.test(head)) n = '0';
    if (n !== null && st[n] === undefined) st[n] = i;
  });
  return st;
}
export { annexStarts };

mkdirSync('www/druki', { recursive: true });
let PREV_DR = null; try { PREV_DR = JSON.parse((await import('node:fs')).readFileSync('dane/druki.json', 'utf8')); } catch (e) {}
const result = { pobrano: new Date().toISOString().slice(0, 10), druki: {} };
const cache = {};
let ok = 0;
for (const f of FORMS) {
  try {
    if (!cache[f.act]) {
      const [y, pos] = f.act.split('/');
      let meta = {};
      try { meta = await (await fetch(API + f.act)).json(); } catch (e) {}
      let buf = null, err = '';
      for (const u of [`${API}${y}/${pos}/text.pdf`, `${API}${y}/${pos}/text/O/D${y}${pos.padStart(4, '0')}.pdf`, `https://eli.gov.pl/eli/DU/${y}/${pos}/ogl/pol/pdf`]) {
        try { buf = await fetchBuf(u); break; } catch (e) { err += ' ' + u + ': ' + e.message; }
      }
      if (!buf) throw new Error('nie pobrano PDF –' + err);
      cache[f.act] = { buf, texts: await pageTexts(buf), meta };
      cache[f.act].starts = annexStarts(cache[f.act].texts);
      console.log(`  ${f.act}: ${cache[f.act].texts.length} str., załączniki od stron:`, JSON.stringify(cache[f.act].starts));
    }
    const { buf, texts, starts, meta } = cache[f.act];
    const key = String(f.zal);
    if (starts[key] === undefined) throw new Error('nie znaleziono załącznika nr ' + f.zal);
    const begin = starts[key];
    const nexts = Object.values(starts).filter(p => p > begin);
    const end = nexts.length ? Math.min(...nexts) - 1 : texts.length - 1;
    const src = await PDFDocument.load(buf);
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, Array.from({ length: end - begin + 1 }, (_, i) => begin + i));
    pages.forEach(p => out.addPage(p));
    out.setTitle(f.id); out.setProducer('Taryfikator – wzór z Dziennika Ustaw');
    const bytes = await out.save();
    writeFileSync(`www/druki/${f.id}.pdf`, bytes);
    result.druki[f.id] = { plik: `druki/${f.id}.pdf`, strony: end - begin + 1, kb: Math.round(bytes.length / 1024),
      zrodlo: 'Dz.U. ' + f.act.replace('/', ' poz. ') + (f.zal ? `, zał. nr ${f.zal}` : ', załącznik'), status: meta.status || '',
      url: `https://eli.gov.pl/eli/DU/${f.act}/ogl` };
    ok++;
    console.log(`  DRUK ${f.id}: strony ${begin + 1}–${end + 1}`);
  } catch (e) {
    console.log(`  DRUK ${f.id}: BŁĄD – ${e.message}`);
    if (existsSync(`dane/druki/${f.id}.pdf`)) {
      copyFileSync(`dane/druki/${f.id}.pdf`, `www/druki/${f.id}.pdf`);
      result.druki[f.id] = (PREV_DR && PREV_DR.druki && PREV_DR.druki[f.id]) || { plik: `druki/${f.id}.pdf`, zrodlo: 'Dz.U. ' + f.act.replace('/', ' poz. ') };
      ok++; console.log(`  DRUK ${f.id}: użyto kopii z poprzedniego pobrania (dane/druki)`);
    }
  }
}
writeFileSync('www/druki.json', JSON.stringify(result));
console.log(`DRUKI: wycięto ${ok} z ${FORMS.length} wzorów.`);

// przeglądarka PDF w aplikacji
mkdirSync('www/pdfjs', { recursive: true });
// wersja legacy – zgodna także ze starszymi WebView w telefonach; do tego dekodery obrazów (wasm), czcionki i mapy znaków
for (const f of ['pdf.min', 'pdf.worker.min']) copyFileSync(`node_modules/pdfjs-dist/legacy/build/${f}.mjs`, `www/pdfjs/${f}.js`);
for (const d of ['wasm', 'standard_fonts', 'cmaps', 'iccs']) cpSync(`node_modules/pdfjs-dist/${d}`, `www/pdfjs/${d}`, { recursive: true });
console.log('PDFJS: skopiowano przeglądarkę PDF.');
