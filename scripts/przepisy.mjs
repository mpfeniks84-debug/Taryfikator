// Pobiera z oficjalnego API Sejmu (ELI) aktualne teksty jednolite i zapisuje
// treść potrzebnych artykułów do www/przepisy.json (aplikacja działa wtedy offline).
// Błędy nie przerywają budowania – brakujące artykuły aplikacja pokaże jako link.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
// ostatnie udane pobranie zapisane w repozytorium (dane/) – używane, gdy źródło jest chwilowo niedostępne
const prev = f => { try { return JSON.parse(readFileSync('dane/' + f, 'utf8')); } catch (e) { return null; } };
const PREV_P = prev('przepisy.json'), PREV_D = prev('dokumenty.json');
import { pdfLines } from './lawpdf.mjs';

const API = 'https://api.sejm.gov.pl/eli/acts/DU/';
const ACTS = {
  kw:  { base: '1971/114',  fallback: '2026/1372', name: 'Kodeks wykroczeń', unit: 'art' },
  prd: { base: '1997/602',  fallback: '2024/1251', name: 'Prawo o ruchu drogowym', unit: 'art' },
  kk:  { base: '1997/553',  fallback: '2026/1342', name: 'Kodeks karny', unit: 'art' },
  rzs: { base: '2002/1393', fallback: '2019/2310', name: 'Rozporządzenie w sprawie znaków i sygnałów drogowych', unit: 'par' },
  pol: { base: '1990/179',  fallback: '2026/1781',  name: 'Ustawa o Policji', unit: 'art', match: /o Policji/i },
  spb: { base: '2013/628',  fallback: '2026/244',  name: 'Ustawa o środkach przymusu bezpośredniego i broni palnej', unit: 'art' },
  sg:  { base: '1990/462',  fallback: '2026/367',  name: 'Ustawa o Straży Granicznej', unit: 'art', match: /Straży Granicznej/i },
  psp: { base: '1991/400',  fallback: '2026/1473', name: 'Ustawa o Państwowej Straży Pożarnej', unit: 'art', match: /Państwowej Straży Pożarnej/i },
  ppd: { base: '2005/1493', fallback: '2024/1673', name: 'Ustawa o przeciwdziałaniu przemocy domowej', unit: 'art', match: /przemocy/i },
  ppoz:{ base: '1991/351',  fallback: '2025/188',  name: 'Ustawa o ochronie przeciwpożarowej', unit: 'art', match: /ochronie przeciwpożarowej/i },
};
const need = JSON.parse(readFileSync('scripts/przepisy-lista.json', 'utf8'));
// jednostki zmienione aktami, których nie ma w tekście jednolitym ani w tekście ujednoliconym Sejmu
// (np. rozporządzenie o znakach) – sprawdzone ręcznie z Dziennikiem Ustaw
const ZMIANY = (() => { try { return JSON.parse(readFileSync('scripts/przepisy-zmiany.json', 'utf8')); } catch (e) { return {}; } })();

async function get(url, type = 'text') {
  const r = await fetch(url, { headers: { 'User-Agent': 'taryfikator-build' } });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return type === 'json' ? r.json() : r.text();
}

// najnowszy tekst jednolity aktu (z listy odniesień w API), inaczej wartość zapasowa
async function latestTJ(base, fallback, match) {
  try {
    const j = await get(API + base, 'json');
    if (match && !match.test(j.title || '')) { console.log('  (akt ' + base + ' to nie ten tytuł – używam ' + fallback + ')'); return fallback; }
    let best = null;
    for (const [k, list] of Object.entries(j.references || {})) {
      if (!/jednolit/i.test(k)) continue;
      for (const x of list) {
        const m = /^DU\/(\d+)\/(\d+)$/.exec(x.id || '');
        if (m && (!best || +m[1] > best[0] || (+m[1] === best[0] && +m[2] > best[1]))) best = [+m[1], +m[2]];
      }
    }
    // świeżo ogłoszony tekst jednolity bywa w liście API dopiero po kilku dniach – wygrywa nowszy
    const fb = fallback.split('/').map(Number);
    if (best && (fb[0] > best[0] || (fb[0] === best[0] && fb[1] > best[1]))) best = fb;
    if (best) return best.join('/');
  } catch (e) { console.log('  (lista tekstów jednolitych niedostępna: ' + e.message + ')'); }
  return fallback;
}

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', bdquo: '„', rdquo: '”', sect: '§' };
function toLines(html) {
  let h = html.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '');
  h = h.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, (m, t) => /^\s*\d+\)\s*$/.test(t.replace(/<[^>]+>/g, '')) ? '' : t);
  h = h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d|tr|section|article|dd|dt|table)>/gi, '\n')
       .replace(/<(p|div|li|h\d|tr|section|article)[\s>][^>]*>/gi, m => '\n' + m);
  h = h.replace(/<[^>]+>/g, '');
  h = h.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
  return h.split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean);
}

function parse(lines, unit) {
  let start = 0;
  const zi = lines.findIndex(l => /^Załącznik do obwieszczenia/i.test(l));
  if (zi >= 0) start = zi;
  // tekst jednolity z Dz.U.: przed ustawą stoi obwieszczenie z cytowanymi przepisami przejściowymi – pomiń je
  else if (lines.slice(0, 60).some(l => /O\s*B\s*W\s*I\s*E\s*S\s*Z\s*C\s*Z\s*E\s*N\s*I\s*E/.test(l))) {
    const a1 = lines.map((l, i) => /^(Art\.|§)\s*1\.\s/.test(l) && !/^[„"]/.test(l) ? i : -1).filter(i => i >= 0);
    const u = lines.findIndex((l, i) => i > 20 && /^(U\s*S\s*T\s*A\s*W\s*A|R\s*O\s*Z\s*P\s*O\s*R\s*Z\s*Ą\s*D\s*Z\s*E\s*N\s*I\s*E)$/.test(l));
    start = u >= 0 ? u : (a1.length ? a1[0] : 0);
  }
  const head = unit === 'par' ? /^§\s*(\d+[a-z]*)\.\s*(.*)$/ : /^Art\.\s*(\d+[a-z]*)\.\s*(.*)$/;
  const stop = /^(CZĘŚĆ|Część|DZIAŁ|Dział|Rozdział|ROZDZIAŁ|Oddział|TYTUŁ|Tytuł)(?=\s|$)/;
  const noise = /^(\d+\)\s*(Zmiany|Niniejsz|Ustawa niniejsza|Przepisy niniejszej|Minister|Rozporządzenie niniejsze)|©Kancelaria|Dziennik Ustaw\s*–)/;
  const out = {};
  let cur = null;
  for (let i = start; i < lines.length; i++) {
    const l = lines[i];
    const m = head.exec(l);
    if (m) { cur = out[m[1]] ? null : (out[m[1]] = []); if (cur) cur.push(l); continue; }
    if (stop.test(l)) { cur = null; continue; }
    if (cur && !noise.test(l)) cur.push(l);
  }
  const res = {};
  for (const [k, v] of Object.entries(out)) res[k] = v.join('\n').slice(0, 9000);
  return res;
}

// tekst aktu: najpierw HTML, a gdy brakuje jednostek – PDF tekstu jednolitego
async function getPdf(tj) {
  const [y, pos] = tj.split('/');
  for (const u of [`${API}${y}/${pos}/text/U/D${y}${pos.padStart(4, '0')}Lj.pdf`, `${API}${y}/${pos}/text.pdf`]) {
    try { const r = await fetch(u, { headers: { 'User-Agent': 'taryfikator-build' } }); if (!r.ok) continue;
      const b = Buffer.from(await r.arrayBuffer()); if (b.subarray(0, 4).toString() === '%PDF') return b; } catch (e) {}
  }
  throw new Error('brak PDF');
}
export { parse };

const result = { pobrano: new Date().toISOString().slice(0, 10), akty: {} };
let ok = 0, all = 0;
for (const [key, a] of Object.entries(ACTS)) {
  const list = need[key] || [];
  all += list.length;
  try {
    const tj = await latestTJ(a.base, a.fallback, a.match);
    console.log(`${a.name}: tekst jednolity Dz.U. ${tj.replace('/', ' poz. ')}`);
    // najpierw PDF tekstu jednolitego (czytelny układ), brakujące jednostki z wersji HTML
    let units = {};
    try { units = parse(await pdfLines(await getPdf(tj)), a.unit); } catch (e) { console.log('  (PDF niedostępny: ' + e.message + ')'); }
    if (list.some(n => !units[n])) {
      try { const hu = parse(toLines(await get(`${API}${tj}/text.html`)), a.unit); for (const n of list) if (!units[n] && hu[n]) units[n] = hu[n]; }
      catch (e) { console.log('  (HTML niedostępny: ' + e.message + ')'); }
    }
    const arts = {};
    const pj = PREV_P && PREV_P.akty && PREV_P.akty[key] && PREV_P.akty[key].jednostki || {};
    for (const n of list) if (units[n]) { arts[n] = units[n]; ok++; } else if (pj[n]) { arts[n] = pj[n]; ok++; console.log(`  ${n}: z poprzedniego pobrania`); } else console.log(`  brak: ${a.unit === 'par' ? '§' : 'art.'} ${n}`);
    console.log(`  znaleziono ${Object.keys(arts).length}/${list.length} (w akcie jednostek: ${Object.keys(units).length})`);
    result.akty[key] = { nazwa: a.name, zrodlo: 'Dz.U. ' + tj.replace('/', ' poz. ') + ' (tekst jednolity)', eli: 'https://eli.gov.pl/eli/DU/' + tj + '/ogl', jednostki: arts };
    const zm = ZMIANY[key];
    if (zm && zm.tj === tj) { for (const [n, txt] of Object.entries(zm.jednostki || {})) if (list.includes(n)) arts[n] = txt; result.akty[key].zrodlo = zm.zrodlo; console.log('  naniesiono zmiany: ' + zm.zrodlo); }
    else if (zm) console.log('  UWAGA: przepisy-zmiany.json dotyczy tekstu ' + zm.tj + ', a najnowszy to ' + tj + ' – sprawdź zmiany');
  } catch (e) {
    console.log(`${a.name}: BŁĄD – ${e.message}`);
    if (PREV_P && PREV_P.akty && PREV_P.akty[key]) { result.akty[key] = PREV_P.akty[key]; ok += Object.keys(PREV_P.akty[key].jednostki || {}).length; console.log('  użyto poprzedniego pobrania'); }
  }
}
writeFileSync('www/przepisy.json', JSON.stringify(result));
console.log(`PRZEPISY: pobrano ${ok} z ${all} jednostek.`);

// ===== Dokumenty PDF dla zakładki „Służby” =====
const DOCS = [
  { id: 'policja', base: '1990/179', tj: true, fallback: '2026/1781', match: /o Policji/i },
  { id: 'spb', base: '2013/628', tj: true, fallback: '2026/244' },
  { id: 'uprawnienia', base: '2023/2535' },
  { id: 'pouczenie', base: '2015/835' },
  { id: 'alkohol', base: '2018/2472' },
  { id: 'sg', base: '1990/462', tj: true, fallback: '2026/367', match: /Straży Granicznej/i },
  { id: 'granica', base: '1990/461', tj: true, fallback: '2026/919', match: /ochronie granicy/i },
  { id: 'sguprawnienia', base: '2023/2693' },
  { id: 'psp', base: '1991/400', tj: true, fallback: '2026/1473', match: /Państwowej Straży Pożarnej/i },
  { id: 'ppoz', base: '1991/351', tj: true, fallback: '2025/188', match: /ochronie przeciwpożarowej/i },
  { id: 'ksrg', base: '2026/872' },
  { id: 'kr', base: '2005/1934' },
  { id: 'prd', base: '1997/602', tj: true, fallback: '2024/1251', match: /ruchu drogowym/i },
  { id: 'kw', base: '1971/114', tj: true, fallback: '2026/1372', match: /wykroczeń/i },
  { id: 'kk', base: '1997/553', tj: true, fallback: '2026/1342', match: /Kodeks karny/i },
  { id: 'rzs', base: '2002/1393', tj: true, fallback: '2019/2310', match: /znaków i sygnałów/i },
  { id: 'krd', base: '2019/2141' },
  { id: 'punkty', base: '2026/724' },
  { id: 'ppd', base: '2005/1493', tj: true, fallback: '2024/1673', match: /przemocy/i },
  { id: 'zkgp30', urls: ['https://edziennik.policja.gov.pl/eli/DU_KGP/2017/64/ogl/pol/pdf'], zrodlo: 'Dz. Urz. KGP 2017 poz. 64' },
  { id: 'zkgp30a', urls: ['https://edziennik.policja.gov.pl/eli/DU_KGP/2019/95/ogl/pol/pdf'], zrodlo: 'Dz. Urz. KGP 2019 poz. 95' },
  { id: 'zkgp30b', urls: ['https://edziennik.policja.gov.pl/eli/DU_KGP/2026/67/ogl/pol/pdf'], zrodlo: 'Dz. Urz. KGP 2026 poz. 67' },
  { id: 'zkgp51', urls: ['https://edziennik.policja.gov.pl/eli/DU_KGP/2026/126/ogl/pol/pdf'], zrodlo: 'Dz. Urz. KGP 2026 poz. 126' },
];
mkdirSync('www/pdf', { recursive: true });
const dok = { pobrano: result.pobrano, pliki: {} };
let pdfOk = 0;
for (const d of DOCS) {
  try {
    let status = '', src = '', urls;
    if (d.urls) { urls = d.urls; }
    else {
      try { status = (await get(API + d.base, 'json')).status || ''; } catch (e) {}
      src = d.tj ? await latestTJ(d.base, d.fallback, d.match) : d.base;
      const [y, pos] = src.split('/');
      urls = [`${API}${y}/${pos}/text/U/D${y}${pos.padStart(4, '0')}Lj.pdf`, `${API}${y}/${pos}/text.pdf`];
    }
    let buf = null, used = '';
    for (const u of urls) {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': 'taryfikator-build' } });
        if (!r.ok) continue;
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length > 1000 && b.subarray(0, 4).toString() === '%PDF') { buf = b; used = u; break; }
      } catch (e) {}
    }
    if (!buf) throw new Error('brak pliku PDF');
    // tekst bez ujednolicenia (text.pdf) – dołączamy obowiązujące akty zmieniające, żeby plik był aktualny
    let zmiany = [];
    if (src && !used.includes('/text/U/')) {
      try {
        const j = await get(API + src, 'json'), refs = j.references || {};
        const cand = [...(refs['Nowelizacje po tekście jednolitym'] || []), ...(d.tj ? [] : (refs['Akty zmieniające'] || []))];
        const today = new Date().toISOString().slice(0, 10), seen = new Set();
        for (const c of cand) {
          const m = /^DU\/(\d+)\/(\d+)$/.exec(c.id || ''); if (!m || seen.has(c.id)) continue; seen.add(c.id);
          const a2 = await get(API + m[1] + '/' + m[2], 'json');
          if (!a2.entryIntoForce || a2.entryIntoForce > today) continue;
          zmiany.push([+m[1], +m[2]]);
        }
        zmiany.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        if (zmiany.length) {
          const { PDFDocument } = await import('pdf-lib');
          const out = await PDFDocument.load(buf, { ignoreEncryption: true });
          for (const [y2, p2] of zmiany) {
            const r = await fetch(`${API}${y2}/${p2}/text.pdf`, { headers: { 'User-Agent': 'taryfikator-build' } });
            if (!r.ok) throw new Error('brak PDF zmiany ' + y2 + '/' + p2);
            const z = await PDFDocument.load(Buffer.from(await r.arrayBuffer()), { ignoreEncryption: true });
            (await out.copyPages(z, z.getPageIndices())).forEach(pg => out.addPage(pg));
          }
          buf = Buffer.from(await out.save());
        }
      } catch (e) { console.log(`  PDF ${d.id}: nie udało się dołączyć zmian – ${e.message}`); zmiany = []; }
    }
    writeFileSync(`www/pdf/${d.id}.pdf`, buf);
    dok.pliki[d.id] = { plik: `pdf/${d.id}.pdf`, url: used, status, kb: Math.round(buf.length / 1024),
      zrodlo: d.zrodlo || ('Dz.U. ' + src.replace('/', ' poz. ') + (d.tj ? ' (tekst jednolity)' : '') + (zmiany.length ? ' + zmiany: ' + zmiany.map(([y2, p2]) => 'Dz.U. ' + y2 + ' poz. ' + p2).join(', ') + ' (w jednym pliku)' : '')) };
    pdfOk++;
    console.log(`  PDF ${d.id}: ${dok.pliki[d.id].zrodlo}, ${dok.pliki[d.id].kb} kB, status: ${status || '?'}`);
  } catch (e) {
    console.log(`  PDF ${d.id}: BŁĄD – ${e.message}`);
    if (existsSync(`dane/pdf/${d.id}.pdf`)) {
      copyFileSync(`dane/pdf/${d.id}.pdf`, `www/pdf/${d.id}.pdf`);
      dok.pliki[d.id] = (PREV_D && PREV_D.pliki && PREV_D.pliki[d.id]) || { plik: `pdf/${d.id}.pdf`, zrodlo: d.zrodlo || '' };
      pdfOk++; console.log(`  PDF ${d.id}: użyto kopii z poprzedniego pobrania (dane/pdf)`);
    }
  }
}
writeFileSync('www/dokumenty.json', JSON.stringify(dok));
console.log(`DOKUMENTY: pobrano ${pdfOk} z ${DOCS.length} plików PDF.`);
