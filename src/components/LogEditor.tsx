import { useState, useRef, useEffect } from 'react';
import type { DayEntry } from '../types';
import { confirmedTotals } from '../logParser.js';
import { iso } from '../campaign';
import {
  fields,
  type Journal,
  type Patch,
  readJournal,
  parseSource,
  validDate,
} from '../utils/runtimeData';

export interface LogProps {
  originals: DayEntry[];
  journal: Journal;
  save: (next: Journal) => void;
}
export default function LogEditor({
  originals,
  journal,
  save,
  today,
  close,
}: LogProps & { today: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<Patch>(journal[today] ?? {});
  const [paste, setPaste] = useState('');
  const [message, setMessage] = useState('');
  const [restore, setRestore] = useState<Journal>();
  const original = originals.find((r) => iso(r) === date);
  const saveAndClose = (next: Journal) => {
    try {
      save(next);
      close();
    } catch (e) {
      setMessage(String(e));
    }
  };
  function preview() {
    try {
      if (!validDate(date) || date > today) throw Error('Choose a valid date first.');
      const dates = paste.match(/\b\d{4}-\d\d-\d\d\b/g) ?? [];
      if (dates.some((d) => d !== date))
        throw Error('Date mismatch. Paste one day matching the selected date.');
      const [row] = parseSource('## ' + date + '\n' + paste.replace(/^## \d{4}-\d\d-\d\d.*$/m, ''));
      const changes: Patch = {};
      const totals = confirmedTotals(paste);
      row.calories = totals.confirmedCalories ?? 0;
      row.protein = totals.confirmedProtein;
      for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
        const value = row[key];
        if (value != null && (key !== 'calories' || value > 0)) changes[key] = value;
      }
      if (row.isBossFight && row.bossName && row.bossOutcome) {
        changes.isBossFight = true;
        changes.bossName = row.bossName;
        changes.bossOutcome = row.bossOutcome;
      } else if (row.upcomingBossName) changes.upcomingBossName = row.upcomingBossName;
      if (row.lift) changes.lift = true;
      if (row.activity) changes.activity = true;
      setDraft({ ...draft, ...changes });
      setMessage(
        Object.keys(changes).length +
          ' fields recognized. Verify the date and raw totals before saving. Adjusted block macros are excluded.',
      );
    } catch (e) {
      setMessage(String(e));
    }
  }
  function backup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(journal, null, 2)], { type: 'application/json' }),
    );
    a.download = 'road-to-40-' + today + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <dialog ref={dialog} onCancel={close} className="editor">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = { ...journal };
          if (Object.keys(draft).length) next[date] = draft;
          else delete next[date];
          saveAndClose(next);
        }}
      >
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold">Daily log</h2>
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
        <label>
          Log date
          <input
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => {
              const d = e.target.value;
              setDate(d);
              setDraft(journal[d] ?? {});
              setMessage('');
              setPaste('');
            }}
          />
        </label>
        <small>
          Enter actual totals. Gray placeholders come from the source. Clear a field to use its source
          value again.
        </small>
        <details>
          <summary>Paste a daily handoff</summary>
          <textarea
            aria-label="Handoff"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder="Raw Calories: 2000&#10;Raw Protein: 170g&#10;App Parse Block…"
          />
          <button type="button" onClick={preview}>
            Preview fields
          </button>
        </details>
        {(original?.adjustedCalories != null || original?.adjustedProtein != null) && (
          <p>
            App block · {original.adjustedCalories ?? '—'} kcal / {original.adjustedProtein ?? '—'} g.
            Excluded from confirmed totals.
          </p>
        )}
        {(draft.bossName || draft.upcomingBossName) && (
          <p>
            Boss encounter · {draft.bossName || draft.upcomingBossName} ·{' '}
            {draft.bossOutcome || 'planned'}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
            <label key={k}>
              {fields[k]}
              <input
                type="number"
                inputMode="decimal"
                min={/waist|weight/i.test(k) ? 0.01 : 0}
                step="any"
                max={k === 'sleep' ? 24 : undefined}
                value={draft[k] ?? ''}
                placeholder={String(original?.[k] ?? '—')}
                onChange={(e) => {
                  const next = { ...draft };
                  if (!e.target.value) delete next[k];
                  else next[k] = e.target.valueAsNumber;
                  setDraft(next);
                }}
              />
            </label>
          ))}
        </div>
        <div className="flex gap-4">
          {(['lift', 'activity'] as const).map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={draft[k] ?? original?.[k] ?? false}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.checked })}
              />{' '}
              {k === 'lift' ? 'Strength' : 'Cardio / Muay Thai'}
            </label>
          ))}
        </div>
        <textarea
          maxLength={2000}
          aria-label="Notes"
          placeholder={original?.notes || 'Training notes or context'}
          value={draft.notes ?? ''}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <small>Saved only in this browser. Local fields take priority over the source log.</small>
        {message && (
          <p role="status" className="text-amber-300">
            {message}
          </p>
        )}
        <button className="accent" type="submit">
          Save daily log
        </button>
        <details>
          <summary>Manage local records ({Object.keys(journal).length})</summary>
          <button type="button" onClick={backup}>
            Export local edits
          </button>
          <label className="block">
            Restore backup
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                setRestore(undefined);
                if (file)
                  try {
                    setRestore(readJournal(await file.text()));
                  } catch {
                    setMessage('Invalid backup. Nothing changed.');
                  }
              }}
            />
          </label>
          {restore && (
            <button type="button" onClick={() => saveAndClose({ ...restore, ...journal })}>
              Import {Object.keys(restore).filter((d) => !journal[d]).length} new dates · keep existing
              records
            </button>
          )}
          {journal[date] && (
            <button
              type="button"
              onClick={() => {
                setDraft({});
                setMessage('Save to remove local changes for this date.');
              }}
            >
              Reset selected date to source
            </button>
          )}
        </details>
      </form>
    </dialog>
  );
}
