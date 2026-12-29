#!/usr/bin/env node
/* The variability table behind the Star Chart's magnitude claims.

   The Bright Star Catalogue lists a variable star at the magnitude it reaches
   at its BRIGHTEST. T Coronae Borealis sits in it at 2.0, and the same
   catalogue's VAR remark says "Nr 2.0 - 10.8v" -- it has been near 10 since
   its 1946 outburst. The chart's catalogue keeps only the single number, so
   the page drew a star at magnitude 2 that nobody can see, offered it in the
   "up now" list, and sorted it among the brightest things in the sky.

   The range is not missing from the source. It is in V/50/notes, in the VAR
   remarks, in a format the catalogue writes consistently: the first
   "bright - faint" pair. So this walks the two V/50 tables the catalogue's
   stars came from and writes, for every star V/50 calls variable, its
   designation and the range its remarks give:

       tools/star-chart-variables.mjs [--refresh]

   Why a committed file and not a runtime fetch: the chart is rated `local` on
   the index -- it opens no socket but for its own data -- and this is 40 kB of
   data that changes never. Same arrangement as the catalogue itself.

   Nothing is guessed. A star is in the table when V/50 fills its VarID column
   or gives it a VAR remark; the range is the first magnitude pair in those
   remarks, kept only when it is physically possible (0 to 20, bright end
   smaller than faint end). Stars whose remarks give only an amplitude keep
   their marker and no range. Downloads are cached in .bsc-cache (git-ignored);
   --refresh re-fetches. */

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

/* "Nr 2.0 - 10.8v, 29000d?  Outbursts 1866 and 1946." -> [2.0, 10.8]. The
   catalogue's own way of writing a range; the first one in the remark is the
   visual one. A pair that is not a magnitude range at all (a period, a
   spectral subtype) is rejected by the bounds, and a remark that gives only an
   amplitude ("Amp. 0.05V") has no pair to find. */
const PAIR = /(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/;
function rangeOf(remarks) {
  const m = PAIR.exec(remarks.join(' '));
  if (!m) return null;
  const lo = Math.min(+m[1], +m[2]), hi = Math.max(+m[1], +m[2]);
  if (!(lo >= 0 && hi <= 20 && lo < hi)) return null;
  return [lo, hi];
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
  note: 'HR -> [variable-star designation or null, brightest V or null, faintest V or null]. A star is here when V/50 marks it variable; the range is the first bright-faint pair in its VAR remark. Built by tools/star-chart-variables.mjs.',
  fields: ['id', 'lo', 'hi']
};

fs.writeFileSync(OUT,
  '{"meta":' + JSON.stringify(meta) + ',\n"vars":{\n' + lines.join(',\n') + '\n}}\n');

const ranged = hrs.filter(hr => rangeOf(remarksByHr.get(hr) || [])).length;
console.log(hrs.length + ' variable stars, ' + ranged + ' with a range -> ' +
  path.relative(ROOT, OUT));
