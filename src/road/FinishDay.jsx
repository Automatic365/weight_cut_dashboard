import { config } from './config.mjs';
import { local } from './engine.mjs';

export function evening(now) {
  const {hour} = local(now, config.zone);
  return hour >= config.phases.evening || hour < config.phases.morning;
}

export default function FinishDay({kcal, protein, previous = false, onClick, now}) {
  const ready = kcal != null && kcal !== '';
  return <>
    <button type={onClick ? 'button' : 'submit'} value="close"
      disabled={!ready} onClick={onClick}
      className={ready && (previous || evening(now)) ? 'gold' : ''}>
      {ready ? <>Matches MacroFactor: {Number(kcal).toLocaleString('en-US')} kcal, {protein == null || protein === '' ? 'protein unknown' : Number(protein) + ' g protein'}. Finish day.</> : 'Add calories to finish the day'}
    </button>
    <small>Something missing? Try pulling down on that day’s MacroFactor food log to resync, then refresh in Journal.</small>
  </>;
}
