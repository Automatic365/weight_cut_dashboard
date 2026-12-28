// node run.mjs [--engine reference|<adapter.mjs>] [--ingest <adapter.mjs>] [--verbose]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { readFileSync } from 'node:fs';
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1]; };
const load = (f) => import(pathToFileURL(path.resolve(f)).href);
const here = new URL('.', import.meta.url);
const BANNED = /\bskip|burn (it|that) off|make up for|cut back|\bcheat|\bfail|punish|\bfast(ing)?\b(?! ?er)|earn (your|it back)/i;

export function mismatches(expect, got, at = '') {
  if (expect && typeof expect === 'object' && !Array.isArray(expect)) {
    if (!got || typeof got !== 'object') return [`${at || 'output'}: expected an object, got ${JSON.stringify(got)}`];
    return Object.entries(expect).flatMap(([k, v]) => mismatches(v, got[k], at ? `${at}.${k}` : k));
  }
  return same(expect, got) ? [] : [`${at}: expected ${JSON.stringify(expect)}, got ${JSON.stringify(got)}`];
}
const shuffle = (a, seed) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
let failed = 0;
const report = (id, title, errs) => { if (errs.length) failed++; if (errs.length || process.argv.includes('--verbose')) console.log(`${errs.length ? 'FAIL' : 'ok  '} ${id}  ${title}${errs.map((e) => '\n       ' + e).join('')}`); };

const name = arg('engine');
if (name || !arg('ingest')) {
  const engine = await load(!name || name === 'reference' ? new URL('engine/reference.mjs', here).pathname : name);
  const { scenarios } = JSON.parse(readFileSync(new URL('fixtures/scenarios.json', here)));
  for (const s of scenarios) {
    const input = { now: s.now, events: s.events, choice: s.choice }, out = engine.evaluate(input), errs = mismatches(s.expect, out);
    // Pace warnings legitimately contain "faster" and "too fast", so they are checked by the per-scenario list only.
    const shown = [out.banner, out.primary].filter(Boolean).map((m) => [m.id, [m.headline, m.body, m.note].filter(Boolean).join(' ')]);
    for (const [id, text] of shown) {
      if (!/^LOSS_/.test(id) && BANNED.test(text)) errs.push(`banned wording: "${text}"`);
      for (const w of s.forbid) if (text.toLowerCase().includes(w)) errs.push(`forbidden here: "${w}" in "${text}"`);
    }
    if (!same(out, engine.evaluate({ ...input, events: shuffle(s.events, 7) }))) errs.push('result depends on the order events arrive');
    if (!same(out, engine.evaluate({ ...input, events: [...s.events, ...s.events] }))) errs.push('result changes when every event is delivered twice');
    report(s.id, s.title, errs);
  }
  console.log(`${scenarios.length} coaching scenarios run`);
}
if (arg('ingest')) {
  const { ingest } = await load(arg('ingest'));
  const { cases } = JSON.parse(readFileSync(new URL('fixtures/ingestion.json', here)));
  for (const c of cases) report(c.id, c.title, mismatches(c.expect, await ingest(c.input, { today: c.today })));
  console.log(`${cases.length} ingestion cases run`);
}
console.log(failed ? `${failed} failed` : 'All passed');
process.exitCode = failed ? 1 : 0;
