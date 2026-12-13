// Wycina wzory formularzy (załączniki) z urzędowych PDF-ów Dziennika Ustaw
// i zapisuje je jako osobne druki w www/druki/ + www/druki.json
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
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
    const head = t.slice(0, 600);
    let m = head.match(/Załącznik(?:i)?\s+nr\s+(\d+)\s+do\s+rozporządzenia/);
    if (m && st[m[1]] === undefined) st[m[1]] = i;
    else if (!m && /Załącznik\s+do\s+rozporządzenia/.test(head) && st['0'] === undefined) st['0'] = i;
    // „Załączniki do rozporządzenia … Załącznik nr 1” – wspólny nagłówek
    m = head.match(/Załączniki\s+do\s+rozporządzenia.{0,200}?Załącznik\s+nr\s+(\d+)/);
    if (m && st[m[1]] === undefined) st[m[1]] = i;
    if (st['1'] === undefined) { const k = t.match(/^.{0,300}Załącznik\s+nr\s+1\b(?!\s+do\s+(?:ustawy|obwieszczenia))/); if (k && /WZÓR|Wzór|wzór/.test(t.slice(0, 900))) st['1'] = i; }
  });
  return st;
}

mkdirSync('www/druki', { recursive: true });
const result = { pobrano: new Date().toISOString().slice(0, 10), druki: {} };
const cache = {};
let ok = 0;
for (const f of FORMS) {
  try {
    if (!cache[f.act]) {
      const [y, pos] = f.act.split('/');
      let meta = {};
      try { meta = await (await fetch(API + f.act)).json(); } catch (e) {}
      const buf = await fetchBuf(`${API}${y}/${pos}/text.pdf`);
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
  } catch (e) { console.log(`  DRUK ${f.id}: BŁĄD – ${e.message}`); }
}
writeFileSync('www/druki.json', JSON.stringify(result));
console.log(`DRUKI: wycięto ${ok} z ${FORMS.length} wzorów.`);

// przeglądarka PDF w aplikacji
mkdirSync('www/pdfjs', { recursive: true });
for (const f of ['pdf.min', 'pdf.worker.min']) copyFileSync(`node_modules/pdfjs-dist/build/${f}.mjs`, `www/pdfjs/${f}.js`);
console.log('PDFJS: skopiowano przeglądarkę PDF.');
