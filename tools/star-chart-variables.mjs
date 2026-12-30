#!/usr/bin/env node
/* Build star-chart/data/variables.json from V/50/catalog and V/50/notes.
   Run node tools/star-chart-variables.mjs [--refresh]. Cache the two source
   tables locally so rebuilding and using the chart can both work offline.
   Keep every VarID or VAR marker, even when no visual range is available. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.bsc-cache');
const OUT = path.join(ROOT, 'star-chart/data/variables.json');

/* VizieR serves the catalogue as tab-separated text on a handful of mirrors.
   The CfA one is listed first because it is the one that answered when this
   was written; the others are the same service under a different roof. */
const MIRRORS = [
  'https://vizier.cfa.harvard.edu/viz-bin/asu-tsv',
  'https://vizier.cds.unistra.fr/viz-bin/asu-tsv',
  'https://vizier.u-strasbg.fr/viz-bin/asu-tsv'
];
const QUERIES = {
  catalog: 'V/50/catalog&-out=HR,VarID,Name&-out.max=unlimited',
  notes: 'V/50/notes&-out=HR,Count,Category,Remark&-out.max=unlimited'
};

const refresh = process.argv.includes('--refresh');

async function fetchTable(name) {
  const file = path.join(CACHE, name + '.tsv');
  if (!refresh && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  let lastErr = null;
  for (const mirror of MIRRORS) {
    try {
      const r = await fetch(mirror + '?-source=' + QUERIES[name]);
      if (!r.ok) { lastErr = new Error(mirror + ' -> ' + r.status); continue; }
      const text = await r.text();
      if (!/^HR\t/m.test(text)) { lastErr = new Error(mirror + ' -> no HR table'); continue; }
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, text);
      return text;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/* VizieR's asu-tsv: comment lines, then a header, a units line, a rule of
   dashes, then the rows. */
function rows(text) {
  const lines = text.split('\n');
  const hi = lines.findIndex(l => l.startsWith('HR\t'));
  if (hi < 0) throw new Error('no HR header');
  return lines.slice(hi + 3)
    .filter(l => l.trim() && !l.startsWith('#'))
    .map(l => l.split('\t').map(c => c.trim()));
}

/* Require an explicit V or v, as in T CrB's "Nr 2.0 - 10.8v".
   A VAR remark may also give a period (HR 3773: 7 - 12d) or a range
   in another band (HR 2405: 7.83 - 10.00B, 8.2 - 10.0p). */
const PAIR = /(?:^|[^\d.\-])(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)\s*[Vv]\b/;
function rangeOf(remarks) {
  const text = remarks.join(' ');
  // A lower bound such as HR 7296's ">15.0v" is not a faint endpoint.
  // A later, smaller oscillation cannot substitute for the full range.
  if (/\d\s*-\s*>\s*\d+(?:\.\d+)?[Vv]\b/.test(text)) return null;
  const m = PAIR.exec(text);
  if (!m) return null;
  const lo = +m[1], hi = +m[2];
  return lo < hi && hi <= 20 ? [lo, hi] : null;
}

/* VarID holds a variable-star name when the star has one ("T CrB", "V640
   Cas"), an NSV number when it does not ("725"), the word "Var" as a
   placeholder, and -- for a star variable only in the small -- the star's own
   Bayer designation ("Alp Ori" for Betelgeuse, which is not a name for a
   variable star). Only the first kind is kept. */
function designation(varId, name) {
  if (!varId || /^\d+$/.test(varId) || /^var\??$/i.test(varId)) return null;
  if (name && name.includes(varId)) return null;
  return varId;
}

const catalog = rows(await fetchTable('catalog'));
const notes = rows(await fetchTable('notes'));

const varIdByHr = new Map();
for (const [hr, varId, name] of catalog) {
  if (varId) varIdByHr.set(hr, { id: designation(varId, name), hr: +hr });
}

const remarksByHr = new Map();
for (const [hr, , category, remark] of notes) {
  if (category.replace(/:$/, '').toUpperCase() !== 'VAR') continue;
  if (!remarksByHr.has(hr)) remarksByHr.set(hr, []);
  remarksByHr.get(hr).push(remark);
}

const hrs = [...new Set([...varIdByHr.keys(), ...remarksByHr.keys()])]
  .sort((a, b) => +a - +b);

const lines = hrs.map(hr => {
  const id = varIdByHr.has(hr) ? varIdByHr.get(hr).id : null;
  const range = rangeOf(remarksByHr.get(hr) || []);
  return '  ' + JSON.stringify(hr) + ': ' +
    JSON.stringify([id, range ? range[0] : null, range ? range[1] : null]);
});

const meta = {
  source: 'Yale Bright Star Catalogue, 5th revised ed. (Hoffleit & Warren 1991), ADC V/50: the VarID column and the VAR remarks',
  note: 'HR -> [variable-star designation or null, brightest V or null, faintest V or null]. A star is here when V/50 marks it variable; the range is the first V or v magnitude pair in its VAR remark. Built by tools/star-chart-variables.mjs.',
  fields: ['id', 'lo', 'hi']
};

fs.writeFileSync(OUT,
  '{"meta":' + JSON.stringify(meta) + ',\n"vars":{\n' + lines.join(',\n') + '\n}}\n');

const ranged = hrs.filter(hr => rangeOf(remarksByHr.get(hr) || [])).length;
console.log(hrs.length + ' variable stars, ' + ranged + ' with a range -> ' +
  path.relative(ROOT, OUT));
