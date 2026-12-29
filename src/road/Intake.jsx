import { config } from './config.mjs';

export function when(at) {
  return new Date(at).toLocaleString('en-US', {
    timeZone: config.zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }) + ' CT';
}

function Origin({event}) {
  if (!event) return null;
  const imported = event.source === 'macrofactor';
  const label = imported ? 'MacroFactor' : event.source === 'link' ? 'Imported link' : 'Manual entry';
  return <small className={imported ? 'via' : ''}>{label} · saved {when(event.at)}</small>;
}

export default function Intake({live, date, target, compact = false}) {
  const day = live.filter(e => e.date === date);
  const total = day.filter(e => e.type === 'total').at(-1);
  const weight = day.filter(e => e.type === 'weight').at(-1);
  const closed = day.some(e => e.type === 'close');
  const goals = !compact && target;
  return <>
    <div className="row">
      <h2>{compact ? 'Saved intake' : 'Today’s intake'}</h2>
      <span className="dayState">{closed ? 'Closed' : 'In progress'}</span>
    </div>
    <table className="nutrition">
      <thead><tr><th scope="col">Nutrient</th><th scope="col">Logged</th>
        {goals && <><th scope="col">Target</th><th scope="col">Left</th></>}
      </tr></thead>
      <tbody>{[['kcal','Calories',''],['protein','Protein','g']].map(([key,title,unit]) => {
        const value = total?.[key];
        const left = goals && value != null ? goals[key] - value : null;
        return <tr key={key}>
          <th scope="row">{title}</th>
          <td>{value == null ? '—' : value + unit}</td>
          {goals && <><td>{goals[key]}{unit}</td>
            <td>{left == null ? '—' : Math.max(0,left) + unit}</td></>}
        </tr>;
      })}</tbody>
    </table>
    {total ? <Origin event={total}/> : <small>No food totals saved yet.</small>}
    {total && total.protein == null && <small>Protein is unknown.</small>}
    <div className="weightLine">
      <div>Weight <strong>{weight ? weight.lb + ' lb' : '—'}</strong></div>
      <Origin event={weight}/>
    </div>
    {closed && <small>Imports paused for this day. Reopen it to accept changes.</small>}
  </>;
}
