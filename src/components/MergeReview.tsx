import { useState } from 'react';
import { reconcile, type Resolution } from '../utils/journalSync';
import type { Journal } from '../utils/runtimeData';

interface Props {
  local: Journal;
  incoming: Journal;
  base?: Journal;
  apply: (journal: Journal) => void;
}
export default function MergeReview({ local, incoming, base = {}, apply }: Props) {
  const [choices, setChoices] = useState<Record<string, Resolution>>({});
  const { conflicts } = reconcile(base, local, incoming);
  const { journal } = reconcile(base, local, incoming, choices);
  return (
    <div className="grid gap-3 py-3">
      <p>
        {Object.keys(incoming).length} incoming dates · {conflicts.length} conflicting fields
      </p>
      {conflicts.map(({ date, field, local, remote }) => {
        const key = date + '/' + field;
        return (
          <fieldset key={key} className="border border-slate-600 p-2 rounded">
            <legend>
              {date} · {field}
            </legend>
            {(['local', 'remote'] as const).map((side) => (
              <label key={side} className="block break-words py-2">
                <input
                  type="radio"
                  name={key}
                  checked={choices[key] === side}
                  onChange={() => setChoices({ ...choices, [key]: side })}
                />{' '}
                {side === 'local' ? 'This device' : 'Incoming'} ·{' '}
                {String((side === 'local' ? local : remote) ?? 'Reset to source')}
              </label>
            ))}
          </fieldset>
        );
      })}
      <button
        type="button"
        disabled={!journal}
        className="disabled:opacity-50"
        onClick={() => journal && apply(journal)}
      >
        {journal ? 'Merge saved records' : 'Choose a value for each conflict'}
      </button>
    </div>
  );
}
