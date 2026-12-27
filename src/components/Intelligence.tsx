import { memo } from 'react';
import { useState } from 'react';
import { finish, iso, plan, nutritionStatus, type summary } from '../campaign';
import type { DayEntry } from '../types';
import { compute7DayAvg, computeProjectionStats } from '../utils/dataProcessing';
import InputsSection from './InputsSection';
import ChartsSection from './ChartsSection';
import NotesFeed from './NotesFeed';
import ProjectionModule from './ProjectionModule';
import HeatmapCell from './HeatmapCell';
import DataIntegrityBanner from './DataIntegrityBanner';
import { computeDataIntegrityReport } from '../utils/dataIntegrity';

interface Props {
  state: ReturnType<typeof summary>;
  rows: DayEntry[];
  today: string;
  fix: boolean;
  setFix: (v: boolean) => void;
}
function Intelligence({ state, rows, today, fix, setFix }: Props) {
  const campaign = rows.filter((r) => iso(r) >= plan.start && iso(r) < finish && iso(r) <= today);
  const [choice, setArchive] = useState<boolean>();
  const archive = choice ?? !campaign.length;
  const [limit, setLimit] = useState(30);
  const [once, setOnce] = useState(0);
  const [daily, setDaily] = useState(0);
  const source = archive
    ? rows.filter((r) => iso(r) <= today && (iso(r) < plan.start || iso(r) >= finish))
    : campaign.map((r) => ({ ...r, status: nutritionStatus(r) }));
  const data = compute7DayAvg(source).slice(-limit);
  const last = data[data.length - 1];
  const week = data.slice(-7);
  const weights = data.filter((d) => d.weight);
  return (
    <>
      <section className="panel">
        <div className="flex flex-wrap gap-3 mb-4">
          <button aria-pressed={!archive} onClick={() => setArchive(false)}>
            2027 campaign
          </button>
          <button aria-pressed={archive} onClick={() => setArchive(true)}>
            Archive
          </button>
          <select
            className="bg-slate-800 p-2 rounded"
            aria-label="Log range"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {[7, 14, 30, 0].map((n) => (
              <option value={n} key={n}>
                {n ? 'Last ' + n + ' entries' : 'All entries'}
              </option>
            ))}
          </select>
          <label className="self-center">
            <input type="checkbox" checked={fix} onChange={(e) => setFix(e.target.checked)} /> Correct
            swapped waist readings
          </label>
        </div>
        {last ? (
          <>
            <h2>
              {iso(data[0])} – {iso(last)}
            </h2>
            <p>
              {archive ? 'Log review' : 'Nutrition review'} ·{' '}
              {week.filter((d) => d.status === 'Pass').length} passes in the last {week.length} entries
            </p>
            <small>
              {archive ? 'Original log ratings' : 'Campaign targets · gray means incomplete'}
            </small>
            <div className="flex flex-wrap gap-1 mt-3">
              {data.map((d) => (
                <HeatmapCell day={d} key={iso(d)} />
              ))}
            </div>
          </>
        ) : (
          <p>No logs in this period.</p>
        )}
      </section>
      {!archive && (
        <section className="panel">
          <div className="eyebrow">Last 7 calendar days</div>
          <h2>
            {state.weekLifts} lifts · {state.weekCardio} conditioning sessions
          </h2>
          <p>
            {state.nights
              ? (state.weekSleep / state.nights).toFixed(1) +
                ' h average sleep across ' +
                state.nights +
                ' nights'
              : 'No sleep records'}{' '}
            · {state.hits} on target / {state.logged} complete nutrition logs
          </p>
        </section>
      )}
      {last && (
        <>
          <DataIntegrityBanner report={computeDataIntegrityReport(data)} />
          <ChartsSection chartData={data} />
          <InputsSection chartData={data} archive={archive} />
          {weights.length >= 7 && (
            <details className="panel">
              <summary className="cursor-pointer">What-if simulator · selected period</summary>
              <ProjectionModule
                goal={archive ? undefined : plan.goal}
                projectionStats={computeProjectionStats(
                  data,
                  once,
                  daily,
                  archive ? undefined : plan.goal,
                )}
                simulatedOneOff={once}
                simulatedDaily={daily}
                setSimulatedDaily={setDaily}
                setSimulatedOneOff={setOnce}
              />
            </details>
          )}
          <NotesFeed chartData={data} />
        </>
      )}
    </>
  );
}

export default memo(Intelligence);
