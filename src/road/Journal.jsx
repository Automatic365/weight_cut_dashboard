import FinishDay from './FinishDay';
import Intake from './Intake';
import { useState } from 'react';
import { changes, read } from './ledger.mjs';
import { ingest, limits } from './ingest.mjs';
import { dayView, fold } from './engine.mjs';

const labels = {
  kcal: 'Calories',
  protein: 'Protein · g',
  weight: 'Weight · lb',
  sleep: 'Sleep · h',
  above: 'Waist (+2″)',
  waist: 'Abdomen (navel)',
  below: 'Below (−2″)',
};
export function values(live, date) {
  const out = {};
  for (const e of live.filter((x) => x.date === date)) {
    if (e.type === 'total') Object.assign(out, { kcal: e.kcal, protein: e.protein });
    if (e.type === 'session') out[e.kind] = true;
    if (['weight', 'above', 'below', 'waist', 'sleep', 'notes'].includes(e.type))
      out[e.type] = e.lb ?? e.inches ?? e.hours ?? e.text;
  }
  return out;
}
function imported(r) {
  const patch = { ...r?.accepted, ...r?.needsConfirmation };
  if ('kcal' in patch || 'protein' in patch) {
    patch.kcal ??= null;
    patch.protein ??= null;
  }
  return patch;
}
export default function Journal({ now, checked, live, today, initial, commit, exit, refresh }) {
  const [date, setDate] = useState(initial?.date && initial.date <= today ? initial.date : today);
  const [base, reset] = useState(() => values(live, date));
  const [edit, set] = useState(() => imported(initial));
  const [paste, write] = useState('');
  const [result, show] = useState(initial);
  const [error, fail] = useState('');
  const [warning, warn] = useState(null);
  const data = { ...values(live, date), ...edit };
  const state = dayView(live, date, today);
  const update = (k, v) => {
    set({ ...edit, [k]: v === '' ? null : v });
    fail('');
    warn(null);
  };
  const blocked = result?.rejected.some((x) =>
    ['kcal', 'protein', 'date', 'id', 'state', 'log'].includes(x.field),
  );
  const pending = result && Object.keys(result.needsConfirmation).length > 0;
  function load(r) {
    show(r);
    fail('');
    warn(null);
    if (!r.rejected.some((x) => x.field === 'date')) {
      setDate(r.date);
      reset(values(live, r.date));
      set(imported(r));
    }
  }
  function submit(action, approved = false) {
    try {
      const events = read(),
        latest = values(fold(events).live, date),
        patch = { ...edit };
      if (result?.id && events.some((x) => x.id.startsWith('link:' + result.id + ':')))
        throw Error('This link was already saved.');
      if (blocked || pending) throw Error('Review the import first.');
      if (
        result &&
        ('kcal' in patch || 'protein' in patch || result.id) &&
        (patch.kcal == null || patch.protein == null)
      )
        throw Error('Review both imported totals together.');
      if ('kcal' in patch || 'protein' in patch) {
        if (!('kcal' in patch)) patch.kcal = base.kcal ?? null;
        if (!('protein' in patch)) patch.protein = base.protein ?? null;
        if (patch.kcal == null && patch.protein != null)
          throw Error('Clear both totals to remove intake, or add calories.');
      }
      for (const k of Object.keys(labels)) if (patch[k] != null) patch[k] = Number(patch[k]);
      if (action === 'close') {
        if (['kcal', 'protein'].some(k => !(k in patch) && latest[k] !== data[k])) {
          refresh(events);
          throw Error('Totals changed. Review the latest numbers before finishing.');
        }
        if (('kcal' in patch ? patch.kcal : latest.kcal) == null)
          throw Error('Enter calories before closing.');
        patch.closed = true;
      }
      if (action === 'reopen') patch.closed = false;
      const messages = [];
      if (window.RoadHealth && action==='close' && date < today && checked !== date)
        messages.push('MacroFactor has not been verified for this day. Confirm the full day including dinner before closing.');
      for (const [k, v] of Object.entries(patch)) {
        if (latest[k] !== base[k] && latest[k] !== v)
          messages.push(
            (labels[k] || k) +
              ' changed elsewhere. Latest ' +
              (latest[k] ?? 'empty') +
              ' · yours ' +
              (v ?? 'clear'),
          );
        else if (result && ['kcal', 'protein'].includes(k) && v != null && latest[k] > v)
          messages.push(labels[k] + ' will decrease from ' + latest[k] + ' to ' + v);
      }
      if (
        messages.length &&
        (!approved || JSON.stringify(warning?.latest) !== JSON.stringify(latest))
      )
        return warn({ latest, messages, action });
      const batch = changes(events, date, patch, result?.id);
      if (!batch.length) throw Error('No changes to save.');
      if (commit(batch)) exit(true);
    } catch (err) {
      fail(err.message);
    }
  }
  return (
    <form
      className="box"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.nativeEvent.submitter?.value || 'save');
      }}
    >
      <div className="row">
        <h2>Daily log</h2>
        <button type="button" onClick={() => exit(false)}>
          Cancel
        </button>
      </div>
      <label>
        Log day · Central
        <input
          type="date"
          required
          value={date}
          disabled={!!result?.id}
          max={today}
          onChange={(e) => {
            setDate(e.target.value);
            reset(values(live, e.target.value));
            set({});
            warn(null);
            fail('');
            show(null);
          }}
        />
      </label>
      <div className="intake">
        <Intake compact live={live} date={date}/>
      </div>
      <details key={date} open={!!result} className="corrections">
      <summary>Advanced · correct totals or paste an update</summary>
      <p>Use only if the saved totals are wrong or missing. These edits stay in Journal.</p>
      {!result?.id && (
        <details>
          <summary>Paste a ChatGPT update</summary>
          <p>Optional. Paste full-day totals to replace the saved numbers, not a single meal.</p>
          <textarea
            aria-label="Update"
            value={paste}
            onChange={(e) => write(e.target.value)}
            placeholder="Raw Calories: 1150&#10;Raw Protein: 95g"
          />
          <button type="button" onClick={() => load(ingest(paste, { today }))}>
            Review update
          </button>
        </details>
      )}
      {result?.id && <p>Review this running total before saving · {result.state}</p>}
      {result?.rejected.map((r, i) => (
        <p key={i} role="alert">
          {r.field} · {r.reason === 'unknown_field' ? 'ignored' : r.reason.replaceAll('_', ' ')}
        </p>
      ))}
      {pending && (
        <button
          type="button"
          onClick={() => {
            show({ ...result, needsConfirmation: {} });
          }}
        >
          Confirm actual intake ·{' '}
          {Object.entries(result.needsConfirmation)
            .map(([k, v]) => labels[k] + ' ' + v)
            .join(' / ')}
        </button>
      )}
      <div className="pair">
        {Object.entries(labels)
          .slice(0, 2)
          .map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                max={limits[k]}
                value={data[k] ?? ''}
                onChange={(e) => update(k, e.target.value)}
              />
            </label>
          ))}
      </div>
      </details>
      <details>
        <summary>More · measurements and training</summary>
        <div className="pair">
          {Object.entries(labels)
            .slice(2)
            .map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  max={limits[k]}
                  value={data[k] ?? ''}
                  onChange={(e) => update(k, e.target.value)}
                />
              </label>
            ))}
        </div>
        <div className="pair">
          {['lift', 'muaythai'].map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={!!data[k]}
                onChange={(e) => update(k, e.target.checked)}
              />
              {k === 'lift' ? 'Lift' : 'Muay Thai'}
            </label>
          ))}
        </div>
        <label>
          Notes
          <textarea
            maxLength={2000}
            value={data.notes ?? ''}
            onChange={(e) => update('notes', e.target.value)}
          />
        </label>
      </details>
      {error && <p role="alert">{error}</p>}
      {warning && (
        <aside role="alert">
          {warning.messages.map((x) => (
            <p key={x}>{x}</p>
          ))}
          <button type="button" onClick={() => submit(warning.action, true)}>
            Use my edits
          </button>
          <button
            type="button"
            onClick={() => {
              const fresh = read();
              refresh(fresh);
              reset(values(fold(fresh).live, date));
              set({});
              warn(null);
              show(null);
            }}
          >
            Keep latest
          </button>
        </aside>
      )}
      {result && (
        <button
          type="button"
          onClick={() => {
            set({});
            show(null);
            warn(null);
            fail('');
          }}
        >
          Discard import
        </button>
      )}
      {state.state !== 'closed' && <p>Finish once all food is logged. This stops imports for this day until you reopen it.</p>}
      <fieldset className="logActions" disabled={blocked || pending || !!warning}>
        <button value="save" disabled={!Object.keys(edit).length}>
          Save changes
        </button>
        {state.state === 'closed' ? (
          <button type="button" onClick={() => submit('reopen')}>
            Reopen day
          </button>
        ) : (
          <FinishDay now={now} previous={date !== today} kcal={data.kcal} protein={data.protein}/>
        )}
      </fieldset>

    </form>
  );
}
