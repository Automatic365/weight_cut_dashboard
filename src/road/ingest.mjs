export const validDate = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().startsWith(d);
export const limits = {
  kcal: 20000,
  protein: 1000,
  sleep: 24,
  weight: 1500,
  waist: 150,
  above: 150,
  below: 150,
};
export function ingest(input, { today }) {
  const accepted = {},
    needsConfirmation = {},
    rejected = [];
  const out = { date: today, accepted, needsConfirmation, rejected };
  const reject = (field, reason) => {
    rejected.push({ field, reason });
    return out;
  };
  const values = new Map();
  function add(field, n, priority) {
    const old = values.get(field);
    if (!old || priority > old.priority) values.set(field, { n, priority });
    else if (priority === old.priority && old.n !== n) old.conflict = true;
  }
  const text = input.trim().replaceAll('**', '');
  if (/^(?:https?:\/\/[^\s#]+)?#log=/.test(text)) {
    const p = new URLSearchParams(text.split('#')[1]);
    for (const k of p.keys()) if (p.getAll(k).length !== 1) return reject(k, 'conflicting');
    if (p.get('log') !== '1') return reject('log', 'invalid');
    out.date = p.get('date');
    if (!validDate(out.date)) return reject('date', 'invalid');
    if (out.date > today) return reject('date', 'future');
    out.id = p.get('id');
    if (!out.id) return reject('id', 'missing');
    if (!/^[\w.-]{1,100}$/.test(out.id)) return reject('id', 'invalid');
    out.state = p.get('state') || 'open';
    if (!['open', 'closed'].includes(out.state)) return reject('state', 'invalid');
    for (const [k, v] of p) {
      if (['log', 'date', 'id', 'state'].includes(k)) continue;
      if (['kcal', 'protein'].includes(k)) add(k, /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN, 2);
      else reject(k, 'unknown_field');
    }
  } else {
    const dates = [...text.matchAll(/^##\s+(\d{4}-\d\d-\d\d)/gm)];
    if (dates.length > 1) return reject('date', 'conflicting');
    out.date = dates[0]?.[1] ?? today;
    if (!validDate(out.date) || out.date > today)
      return reject('date', out.date > today ? 'future' : 'invalid');
    let raw = false;
    for (let line of text.split(/[\n|]/)) {
      line = line.trim().replace(/^[-*]\s+/, '');
      if (
        /^(?:#+\s*)?(?:unadjusted|raw|confirmed|reported|logged) (?:daily )?(?:totals?|intake)\s*:?$/i.test(
          line,
        )
      ) {
        raw = true;
        continue;
      }
      if (/^(#|app parse block|adjusted|protocol|tomorrow)/i.test(line)) {
        raw = false;
        continue;
      }
      const parts = line.match(/^([^:]+):\s*(.*)$/);
      if (!parts) {
        const m = line.match(/^(?:(?:raw|confirmed|total) )?(calories|protein)\b/i);
        if (m) reject(m[1].toLowerCase() === 'protein' ? 'protein' : 'kcal', 'missing_colon');
        continue;
      }
      const label = parts[1].trim().toLowerCase(),
        v = parts[2].trim();
      if (/^(status|fast|daily adherence score|boss .*)$/.test(label)) continue;
      if (['strength completed', 'muay thai completed'].includes(label)) {
        if (!/^(yes|no)$/i.test(v)) reject(label, 'invalid');
        else add(label.startsWith('muay') ? 'muaythai' : 'lift', /^yes$/i.test(v), 2);
        continue;
      }
      const key = label.replace(/^(raw|confirmed|total) /, '').replace(/ \(raw\)$/, '');
      const k = Object.entries({
        calories: 'kcal',
        protein: 'protein',
        sleep: 'sleep',
        weight: 'weight',
        'abdomen (navel)': 'waist',
        '+2"': 'above',
        below: 'below',
      }).find(([name]) => key === name)?.[1];
      if (!k) {
        reject(label, 'unknown_field');
        continue;
      }
      const h = k === 'sleep' && v.match(/^(\d+)h\s*([0-5]?\d)m$/i);
      if (h) {
        add(k, Math.round((+h[1] + h[2] / 60) * 100) / 100, 2);
        continue;
      }
      if (/\d\s*(?:-|–|to)\s*\d/.test(v)) {
        reject(k, 'range');
        continue;
      }
      const m = v.match(
        /^(~|≈|about )?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(?:kcal|calories|g|lb|in|h|")?\s*(.*)$/i,
      );
      if (!m) {
        reject(k, 'invalid');
        continue;
      }
      const explicit = raw || /^(raw|confirmed) /.test(label) || !['kcal', 'protein'].includes(k);
      add(
        k,
        Number(m[2].replaceAll(',', '') + '.' + (m[3] || '0')),
        explicit && !m[1] && !m[4] ? 2 : 1,
      );
    }
  }
  for (const [k, { n, priority, conflict }] of values) {
    if (rejected.some((r) => r.field === k)) continue;
    if (conflict) reject(k, 'conflicting');
    else if (typeof n === 'number' && (!Number.isFinite(n) || n < 0 || n > limits[k]))
      reject(k, 'out_of_range');
    else (priority === 2 ? accepted : needsConfirmation)[k] = n;
  }
  return out;
}
